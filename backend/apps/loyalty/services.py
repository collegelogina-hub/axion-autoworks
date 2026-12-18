from datetime import timedelta
from decimal import Decimal, ROUND_DOWN
import uuid
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from apps.bookings.models import Booking
from apps.loyalty.models import (
    CreditReservation,
    CreditTransaction,
    CustomerCreditAccount,
    CustomerOffer,
    LoyaltyConfiguration,
    Offer,
)
from apps.operations.models import BusinessSettings


def expire_stale_credits(account: CustomerCreditAccount) -> Decimal:
    """Expires any EARNED credit transactions past expires_at and reconciles account balance."""
    now = timezone.now()
    stale_txs = list(
        CreditTransaction.objects.select_for_update().filter(
            account=account,
            transaction_type=CreditTransaction.TYPE_EARNED,
            status=CreditTransaction.STATUS_COMPLETED,
            expires_at__isnull=False,
            expires_at__lte=now,
            remaining_amount__gt=Decimal("0.00"),
        )
    )
    total_expired = Decimal("0.00")
    for tx in stale_txs:
        exp_amt = min(tx.remaining_amount, account.available_balance)
        tx.remaining_amount = Decimal("0.00")
        tx.save(update_fields=["remaining_amount"])
        if exp_amt > Decimal("0.00"):
            account.available_balance = max(
                Decimal("0.00"), account.available_balance - exp_amt
            )
            account.save(update_fields=["available_balance", "updated_at"])
            CreditTransaction.objects.create(
                account=account,
                customer=account.customer,
                transaction_type=CreditTransaction.TYPE_EXPIRED,
                status=CreditTransaction.STATUS_COMPLETED,
                amount=-exp_amt,
                remaining_amount=Decimal("0.00"),
                balance_after=account.available_balance,
                description=f"Expired credits from {tx.created_at.date().isoformat()}",
                idempotency_key=f"expire-{tx.id}",
            )
            total_expired += exp_amt
    return total_expired


def _consume_fifo_earned_credits(account: CustomerCreditAccount, credits_used: Decimal) -> None:
    """Consumes remaining_amount from oldest unexpired EARNED entries for accurate expiry."""
    to_consume = credits_used
    if to_consume <= Decimal("0.00"):
        return
    earned_qs = (
        CreditTransaction.objects.select_for_update()
        .filter(
            account=account,
            transaction_type=CreditTransaction.TYPE_EARNED,
            status=CreditTransaction.STATUS_COMPLETED,
            remaining_amount__gt=Decimal("0.00"),
        )
        .order_by("expires_at", "created_at")
    )
    for tx in earned_qs:
        if to_consume <= Decimal("0.00"):
            break
        take = min(tx.remaining_amount, to_consume)
        tx.remaining_amount = tx.remaining_amount - take
        tx.save(update_fields=["remaining_amount"])
        to_consume -= take


def _customer_completed_bookings_count(user) -> int:
    if not user or not user.is_authenticated:
        return 0
    return Booking.objects.filter(
        customer=user, status=Booking.STATUS_COMPLETED
    ).count()


def _offer_usage_by_customer(offer: Offer, user) -> int:
    if not user or not user.is_authenticated:
        return 0
    return (
        Booking.objects.filter(customer=user, applied_offer=offer)
        .exclude(status__in=[Booking.STATUS_REJECTED, Booking.STATUS_CANCELLED])
        .count()
    )


def evaluate_offer_for_context(
    *,
    offer: Offer,
    user,
    vehicle_type_slug: str | None = None,
    resolved_items: list[dict] | None = None,
    subtotal: Decimal | None = None,
) -> tuple[bool, str, Decimal, CustomerOffer | None]:
    """
    Validates whether `offer` is eligible for the given customer and cart items.
    Returns (is_eligible, reason, discount_amount, matching_customer_offer).
    """
    now = timezone.now()
    if not offer.is_active:
        return False, "Offer is currently inactive.", Decimal("0.00"), None
    if now < offer.start_at:
        return False, "Offer has not started yet.", Decimal("0.00"), None
    if now > offer.end_at:
        return False, "Offer has expired.", Decimal("0.00"), None

    if offer.total_usage_limit is not None and offer.times_used >= offer.total_usage_limit:
        return False, "Offer total usage limit reached.", Decimal("0.00"), None

    matched_cust_offer = None
    if user and user.is_authenticated:
        cust_used = _offer_usage_by_customer(offer, user)
        if cust_used >= offer.per_customer_limit:
            return False, "You have already reached the usage limit for this offer.", Decimal("0.00"), None
        matched_cust_offer = (
            CustomerOffer.objects.filter(
                customer=user,
                offer=offer,
                status=CustomerOffer.STATUS_QUALIFIED,
            )
            .filter(Q(expires_at__isnull=True) | Q(expires_at__gt=now))
            .order_by("expires_at")
            .first()
        )
    else:
        if offer.customer_eligibility_rule in (
            Offer.ELIGIBILITY_RETURNING,
            Offer.ELIGIBILITY_QUALIFIED,
        ):
            return False, "Sign in to redeem this personalized offer.", Decimal("0.00"), None

    rule = offer.customer_eligibility_rule
    if rule == Offer.ELIGIBILITY_NEW and _customer_completed_bookings_count(user) > 0:
        return False, "Valid only for first-time customers.", Decimal("0.00"), None
    if rule == Offer.ELIGIBILITY_RETURNING and _customer_completed_bookings_count(user) == 0:
        return False, "Valid only for returning customers.", Decimal("0.00"), None
    if rule == Offer.ELIGIBILITY_QUALIFIED and not matched_cust_offer:
        return False, "You have not qualified for this offer yet.", Decimal("0.00"), None

    # Vehicle compatibility check
    elig_vts = list(offer.eligible_vehicle_types.values_list("slug", flat=True))
    if elig_vts and vehicle_type_slug and vehicle_type_slug not in elig_vts:
        return False, "Offer is not valid for the selected vehicle type.", Decimal("0.00"), None

    # Service compatibility & eligible base calculation
    elig_service_ids = set(offer.eligible_services.values_list("id", flat=True))
    if resolved_items is not None:
        if elig_service_ids:
            matching_sum = sum(
                (item["line_total"] for item in resolved_items if item["service"].id in elig_service_ids),
                Decimal("0.00"),
            )
            if matching_sum <= Decimal("0.00"):
                return False, "Offer is not valid for the selected services.", Decimal("0.00"), None
        else:
            matching_sum = subtotal if subtotal is not None else sum(
                (item["line_total"] for item in resolved_items), Decimal("0.00")
            )
    else:
        matching_sum = subtotal or Decimal("0.00")

    effective_subtotal = subtotal if subtotal is not None else matching_sum
    if effective_subtotal < offer.min_bill_amount:
        return (
            False,
            f"Minimum bill of {offer.min_bill_amount} is required.",
            Decimal("0.00"),
            None,
        )

    if offer.discount_type == Offer.DISCOUNT_PERCENTAGE:
        discount = (matching_sum * offer.discount_value / Decimal("100.00")).quantize(
            Decimal("0.01")
        )
    else:
        discount = min(offer.discount_value, matching_sum)

    if offer.max_discount_amount is not None:
        discount = min(discount, offer.max_discount_amount)
    discount = min(discount, effective_subtotal).quantize(Decimal("0.01"))
    return True, "Eligible", discount, matched_cust_offer


def calculate_checkout_breakdown(
    *,
    user,
    resolved_items: list[dict],
    subtotal: Decimal,
    vehicle_type_slug: str,
    offer_id: int | None = None,
    requested_credits: Decimal = Decimal("0.00"),
) -> dict:
    biz = BusinessSettings.get_solo()
    loyalty_cfg = LoyaltyConfiguration.get_solo()

    offer_obj = None
    cust_offer_obj = None
    offer_discount = Decimal("0.00")

    if offer_id:
        offer_obj = Offer.objects.filter(id=offer_id).first()
        if not offer_obj:
            raise ValidationError("Selected offer was not found.")
        ok, reason, discount, matched_co = evaluate_offer_for_context(
            offer=offer_obj,
            user=user,
            vehicle_type_slug=vehicle_type_slug,
            resolved_items=resolved_items,
            subtotal=subtotal,
        )
        if not ok:
            raise ValidationError(reason)
        offer_discount = discount
        cust_offer_obj = matched_co

    post_offer_subtotal = max(Decimal("0.00"), subtotal - offer_discount)

    # Loyalty credit eligibility
    available_credits = Decimal("0.00")
    max_redeemable_credits = Decimal("0.00")
    redemption_blocked_reason = ""

    if user and user.is_authenticated and loyalty_cfg.is_enabled:
        account = CustomerCreditAccount.get_for_customer(user)
        available_credits = account.available_balance
        if offer_obj and not loyalty_cfg.allow_combine_with_offers:
            redemption_blocked_reason = "Credits cannot be combined with promotional offers."
        elif available_credits < loyalty_cfg.min_redemption_balance:
            redemption_blocked_reason = (
                f"Minimum balance of {loyalty_cfg.min_redemption_balance} credits required."
            )
        elif post_offer_subtotal < loyalty_cfg.min_qualifying_transaction:
            redemption_blocked_reason = (
                f"Minimum bill of {loyalty_cfg.min_qualifying_transaction} required to redeem credits."
            )
        else:
            eligible_bill = post_offer_subtotal
            max_discount_value = (
                eligible_bill * loyalty_cfg.max_redemption_percent / Decimal("100.00")
            ).quantize(Decimal("0.01"))
            max_by_percent = (
                max_discount_value / loyalty_cfg.credit_monetary_value
            ).quantize(Decimal("0.01"), rounding=ROUND_DOWN)
            cap = min(available_credits, max_by_percent)
            if loyalty_cfg.max_credits_per_transaction is not None:
                cap = min(cap, loyalty_cfg.max_credits_per_transaction)
            max_redeemable_credits = max(Decimal("0.00"), cap)
    elif not (user and user.is_authenticated):
        redemption_blocked_reason = "Sign in to earn and redeem loyalty credits."

    req_credits = Decimal(requested_credits or "0.00").quantize(Decimal("0.01"))
    if req_credits < Decimal("0.00"):
        raise ValidationError("Credits to redeem cannot be negative.")
    if req_credits > Decimal("0.00"):
        if not (user and user.is_authenticated):
            raise ValidationError("You must be signed in to redeem loyalty credits.")
        if req_credits > max_redeemable_credits:
            raise ValidationError(
                f"Requested credits ({req_credits}) exceed maximum redeemable limit ({max_redeemable_credits})."
            )

    credits_discount = min(
        post_offer_subtotal,
        (req_credits * loyalty_cfg.credit_monetary_value).quantize(Decimal("0.01")),
    )
    taxable_amount = max(Decimal("0.00"), post_offer_subtotal - credits_discount)
    tax_rate = biz.tax_percentage or Decimal("0.00")
    tax_amount = (taxable_amount * tax_rate / Decimal("100.00")).quantize(Decimal("0.01"))
    total_amount = (taxable_amount + tax_amount).quantize(Decimal("0.01"))

    return {
        "subtotal": subtotal,
        "offer": offer_obj,
        "customer_offer": cust_offer_obj,
        "offer_discount_amount": offer_discount,
        "available_credits": available_credits,
        "max_redeemable_credits": max_redeemable_credits,
        "credit_monetary_value": loyalty_cfg.credit_monetary_value,
        "max_redemption_percent": loyalty_cfg.max_redemption_percent,
        "redemption_blocked_reason": redemption_blocked_reason,
        "credits_redeemed": req_credits,
        "credits_discount_amount": credits_discount,
        "tax_rate": tax_rate,
        "tax_amount": tax_amount,
        "total_amount": total_amount,
        "loyalty_config_snapshot": loyalty_cfg.to_snapshot(),
    }


def reserve_credits_for_booking(
    *,
    booking: Booking,
    user,
    credits_to_redeem: Decimal,
    discount_value: Decimal,
) -> CreditReservation | None:
    if credits_to_redeem <= Decimal("0.00"):
        return None
    account = CustomerCreditAccount.objects.select_for_update().get_or_create(customer=user)[0]
    expire_stale_credits(account)
    if account.available_balance < credits_to_redeem:
        raise ValidationError(
            "Insufficient available loyalty credits. Another booking may have reserved your balance."
        )
    account.available_balance = (account.available_balance - credits_to_redeem).quantize(
        Decimal("0.01")
    )
    account.reserved_balance = (account.reserved_balance + credits_to_redeem).quantize(
        Decimal("0.01")
    )
    account.save(update_fields=["available_balance", "reserved_balance", "updated_at"])

    return CreditReservation.objects.create(
        account=account,
        booking=booking,
        credits_reserved=credits_to_redeem,
        discount_value=discount_value,
        status=CreditReservation.STATUS_RESERVED,
        expires_at=timezone.now() + timedelta(hours=24),
    )


def confirm_credit_reservation(booking: Booking, invoice=None) -> None:
    reservation = (
        CreditReservation.objects.select_for_update()
        .filter(booking=booking, status=CreditReservation.STATUS_RESERVED)
        .first()
    )
    if not reservation:
        return
    account = CustomerCreditAccount.objects.select_for_update().get(id=reservation.account_id)
    amt = reservation.credits_reserved
    account.reserved_balance = max(Decimal("0.00"), account.reserved_balance - amt)
    account.lifetime_redeemed = account.lifetime_redeemed + amt
    account.save(update_fields=["reserved_balance", "lifetime_redeemed", "updated_at"])

    _consume_fifo_earned_credits(account, amt)

    reservation.status = CreditReservation.STATUS_CONFIRMED
    reservation.resolved_at = timezone.now()
    reservation.save(update_fields=["status", "resolved_at"])

    CreditTransaction.objects.get_or_create(
        idempotency_key=f"redeem-{booking.id}",
        defaults={
            "account": account,
            "customer": account.customer,
            "transaction_type": CreditTransaction.TYPE_REDEEMED,
            "status": CreditTransaction.STATUS_COMPLETED,
            "amount": -amt,
            "remaining_amount": Decimal("0.00"),
            "balance_after": account.available_balance,
            "booking": booking,
            "invoice": invoice,
            "description": f"Redeemed {amt} credits on booking {booking.booking_reference}",
        },
    )


def release_credit_reservation(booking: Booking) -> None:
    reservation = (
        CreditReservation.objects.select_for_update()
        .filter(booking=booking, status=CreditReservation.STATUS_RESERVED)
        .first()
    )
    if not reservation:
        return
    account = CustomerCreditAccount.objects.select_for_update().get(id=reservation.account_id)
    amt = reservation.credits_reserved
    account.reserved_balance = max(Decimal("0.00"), account.reserved_balance - amt)
    account.available_balance = account.available_balance + amt
    account.save(update_fields=["reserved_balance", "available_balance", "updated_at"])

    reservation.status = CreditReservation.STATUS_RELEASED
    reservation.resolved_at = timezone.now()
    reservation.save(update_fields=["status", "resolved_at"])


def reverse_booking_credits_on_refund(booking: Booking, reason: str = "Booking refunded/cancelled") -> None:
    """Releases reserved credits or reverses confirmed redeemed & earned credits."""
    release_credit_reservation(booking)

    confirmed_res = (
        CreditReservation.objects.select_for_update()
        .filter(booking=booking, status=CreditReservation.STATUS_CONFIRMED)
        .first()
    )
    if confirmed_res:
        account = CustomerCreditAccount.objects.select_for_update().get(id=confirmed_res.account_id)
        amt = confirmed_res.credits_reserved
        account.available_balance = account.available_balance + amt
        account.lifetime_redeemed = max(Decimal("0.00"), account.lifetime_redeemed - amt)
        account.save(update_fields=["available_balance", "lifetime_redeemed", "updated_at"])
        confirmed_res.status = CreditReservation.STATUS_REVERSED
        confirmed_res.resolved_at = timezone.now()
        confirmed_res.save(update_fields=["status", "resolved_at"])

        CreditTransaction.objects.get_or_create(
            idempotency_key=f"reverse-redeem-{booking.id}",
            defaults={
                "account": account,
                "customer": account.customer,
                "transaction_type": CreditTransaction.TYPE_REVERSED,
                "status": CreditTransaction.STATUS_COMPLETED,
                "amount": amt,
                "remaining_amount": amt,
                "balance_after": account.available_balance,
                "booking": booking,
                "description": f"Reversed {amt} redeemed credits ({reason})",
            },
        )

    if booking.customer and booking.credits_earned > Decimal("0.00"):
        earn_tx = CreditTransaction.objects.filter(
            idempotency_key=f"earn-{booking.id}",
            transaction_type=CreditTransaction.TYPE_EARNED,
        ).first()
        if earn_tx and not CreditTransaction.objects.filter(
            idempotency_key=f"reverse-earn-{booking.id}"
        ).exists():
            account = CustomerCreditAccount.objects.select_for_update().get(
                customer=booking.customer
            )
            rev_amt = min(booking.credits_earned, account.available_balance)
            account.available_balance = max(Decimal("0.00"), account.available_balance - rev_amt)
            account.lifetime_earned = max(
                Decimal("0.00"), account.lifetime_earned - booking.credits_earned
            )
            account.save(update_fields=["available_balance", "lifetime_earned", "updated_at"])
            earn_tx.remaining_amount = Decimal("0.00")
            earn_tx.save(update_fields=["remaining_amount"])
            CreditTransaction.objects.create(
                account=account,
                customer=booking.customer,
                transaction_type=CreditTransaction.TYPE_REVERSED,
                status=CreditTransaction.STATUS_COMPLETED,
                amount=-rev_amt,
                remaining_amount=Decimal("0.00"),
                balance_after=account.available_balance,
                booking=booking,
                description=f"Reversed earned credits on {booking.booking_reference} ({reason})",
                idempotency_key=f"reverse-earn-{booking.id}",
            )


def award_credits_on_payment(booking: Booking, invoice=None) -> Decimal:
    """Awards loyalty credits idempotently once payment is confirmed."""
    if not booking.customer or booking.payment_status != Booking.PAY_STATUS_PAID:
        return Decimal("0.00")

    idem_key = f"earn-{booking.id}"
    existing = CreditTransaction.objects.filter(idempotency_key=idem_key).first()
    if existing:
        return existing.amount

    cfg = LoyaltyConfiguration.get_solo()
    if not cfg.is_enabled:
        return Decimal("0.00")

    elig_service_ids = set(cfg.eligible_services.values_list("id", flat=True))
    if elig_service_ids:
        eligible_items_sum = sum(
            (
                item.line_total
                for item in booking.items.all()
                if item.service_id in elig_service_ids
            ),
            Decimal("0.00"),
        )
    else:
        eligible_items_sum = booking.subtotal

    if eligible_items_sum <= Decimal("0.00"):
        return Decimal("0.00")

    if cfg.earn_on_discounted_bills:
        total_discount = booking.offer_discount_amount + booking.credits_discount_amount
        ratio = (eligible_items_sum / booking.subtotal) if booking.subtotal > 0 else Decimal("1")
        base_spend = max(Decimal("0.00"), eligible_items_sum - (total_discount * ratio))
    else:
        base_spend = eligible_items_sum

    if cfg.earn_on_taxes:
        base_spend += booking.tax_amount

    if base_spend < cfg.min_qualifying_transaction:
        return Decimal("0.00")

    units = (base_spend // cfg.spend_unit_amount)
    earned = (units * cfg.credits_per_unit).quantize(Decimal("0.01"))
    if earned <= Decimal("0.00"):
        return Decimal("0.00")

    account = CustomerCreditAccount.objects.select_for_update().get_or_create(
        customer=booking.customer
    )[0]
    expire_stale_credits(account)

    expires_at = (
        timezone.now() + timedelta(days=cfg.credit_expiry_days)
        if cfg.credit_expiry_days
        else None
    )
    account.available_balance = account.available_balance + earned
    account.lifetime_earned = account.lifetime_earned + earned
    account.save(update_fields=["available_balance", "lifetime_earned", "updated_at"])

    CreditTransaction.objects.create(
        account=account,
        customer=booking.customer,
        transaction_type=CreditTransaction.TYPE_EARNED,
        status=CreditTransaction.STATUS_COMPLETED,
        amount=earned,
        remaining_amount=earned,
        balance_after=account.available_balance,
        booking=booking,
        invoice=invoice,
        expires_at=expires_at,
        description=f"Earned {earned} credits from booking {booking.booking_reference}",
        idempotency_key=idem_key,
    )

    booking.credits_earned = earned
    if not booking.loyalty_config_snapshot:
        booking.loyalty_config_snapshot = cfg.to_snapshot()
    booking.save(update_fields=["credits_earned", "loyalty_config_snapshot", "updated_at"])

    if invoice:
        invoice.credits_earned = earned
        invoice.save(update_fields=["credits_earned"])

    return earned


def evaluate_post_service_offer_qualifications(booking: Booking) -> list[CustomerOffer]:
    """
    Checks if completing & paying for `booking` qualifies the customer for an automatic
    next-service reward (e.g., First Car Wash completed & paid -> 30% off Second Car Wash within 30 days).
    """
    if not booking.customer:
        return []
    if booking.status != Booking.STATUS_COMPLETED:
        return []

    now = timezone.now()
    booking_items = list(booking.items.select_related("service__category").all())
    booking_service_ids = {i.service_id for i in booking_items if i.service_id}
    booking_cat_ids = {
        i.service.category_id for i in booking_items if i.service_id and i.service
    }

    rules = Offer.objects.filter(
        is_active=True,
        start_at__lte=now,
        end_at__gte=now,
    ).filter(
        Q(trigger_service_categories__isnull=False) | Q(trigger_services__isnull=False)
    ).distinct()

    unlocked = []
    for rule_offer in rules:
        if rule_offer.require_paid_for_trigger and booking.payment_status != Booking.PAY_STATUS_PAID:
            continue

        trig_cats = set(rule_offer.trigger_service_categories.values_list("id", flat=True))
        trig_svcs = set(rule_offer.trigger_services.values_list("id", flat=True))
        matches_trigger = bool(
            (trig_cats & booking_cat_ids) or (trig_svcs & booking_service_ids)
        )
        if not matches_trigger:
            continue

        # Must be customer's FIRST qualifying completed & paid booking for these categories/services
        prior_qs = Booking.objects.filter(
            customer=booking.customer,
            status=Booking.STATUS_COMPLETED,
        ).exclude(id=booking.id)
        if rule_offer.require_paid_for_trigger:
            prior_qs = prior_qs.filter(payment_status=Booking.PAY_STATUS_PAID)
        if trig_cats or trig_svcs:
            prior_qs = prior_qs.filter(
                Q(items__service__category_id__in=trig_cats)
                | Q(items__service_id__in=trig_svcs)
            ).distinct()
        if prior_qs.exists():
            continue

        target_offer = rule_offer.auto_unlock_offer or rule_offer
        validity_days = target_offer.qualification_validity_days or 30
        expires_at = now + timedelta(days=validity_days)

        cust_offer, created = CustomerOffer.objects.get_or_create(
            customer=booking.customer,
            offer=target_offer,
            source_booking=booking,
            defaults={
                "status": CustomerOffer.STATUS_QUALIFIED,
                "expires_at": expires_at,
                "message": (
                    f"Congratulations! Your next eligible service qualifies for "
                    f"{target_offer.title}."
                ),
            },
        )
        if created:
            unlocked.append(cust_offer)

    return unlocked


def mark_offer_used_on_booking(booking: Booking) -> None:
    if booking.applied_offer_id:
        offer = Offer.objects.select_for_update().filter(id=booking.applied_offer_id).first()
        if offer:
            offer.times_used += 1
            offer.save(update_fields=["times_used"])
    if booking.applied_customer_offer_id:
        co = (
            CustomerOffer.objects.select_for_update()
            .filter(id=booking.applied_customer_offer_id)
            .first()
        )
        if co:
            co.times_used += 1
            co.redeemed_at = timezone.now()
            if co.times_used >= co.offer.per_customer_limit:
                co.status = CustomerOffer.STATUS_REDEEMED
            co.save(update_fields=["times_used", "redeemed_at", "status"])


def release_offer_usage_on_cancel(booking: Booking) -> None:
    if booking.applied_offer_id:
        offer = Offer.objects.select_for_update().filter(id=booking.applied_offer_id).first()
        if offer and offer.times_used > 0:
            offer.times_used -= 1
            offer.save(update_fields=["times_used"])
    if booking.applied_customer_offer_id:
        co = (
            CustomerOffer.objects.select_for_update()
            .filter(id=booking.applied_customer_offer_id)
            .first()
        )
        if co and co.times_used > 0:
            co.times_used -= 1
            if co.status == CustomerOffer.STATUS_REDEEMED:
                co.status = (
                    CustomerOffer.STATUS_EXPIRED
                    if co.expires_at and co.expires_at < timezone.now()
                    else CustomerOffer.STATUS_QUALIFIED
                )
            co.save(update_fields=["times_used", "status"])
