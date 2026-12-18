from datetime import timedelta
from decimal import Decimal
import uuid
from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.accounts.models import User
from apps.accounts.permissions import IsOwner, IsOwnerOrStaff
from apps.bookings.models import Booking
from apps.loyalty.models import (
    CreditTransaction,
    CustomerCreditAccount,
    CustomerOffer,
    LoyaltyConfiguration,
    Offer,
)
from apps.loyalty.serializers import (
    CreditTransactionSerializer,
    CustomerCreditAccountSerializer,
    CustomerOfferSerializer,
    LoyaltyConfigurationSerializer,
    OfferSerializer,
)
from apps.loyalty.services import evaluate_offer_for_context, expire_stale_credits
from apps.operations.models import AuditLog


class PublicCustomerOffersView(APIView):
    """Returns backend-verified offers categorized for the customer (available, qualified, redeemed, expired)."""

    permission_classes = [permissions.AllowAny]

    def get(self, request):
        now = timezone.now()
        user = request.user if request.user.is_authenticated else None

        if user:
            # Mark any newly expired CustomerOffers
            CustomerOffer.objects.filter(
                customer=user,
                status=CustomerOffer.STATUS_QUALIFIED,
                expires_at__isnull=False,
                expires_at__lt=now,
            ).update(status=CustomerOffer.STATUS_EXPIRED)

        all_offers = (
            Offer.objects.prefetch_related(
                "eligible_services",
                "eligible_vehicle_types",
                "trigger_service_categories",
                "customer_qualifications",
            )
            .all()
        )

        available_offers = []
        expired_offers = []

        for offer in all_offers:
            serialized = OfferSerializer(offer, context={"request": request}).data
            if offer.lifecycle_status == "EXPIRED":
                expired_offers.append(serialized)
                continue
            if offer.lifecycle_status != "ACTIVE":
                continue

            if user:
                ok, reason, _, _ = evaluate_offer_for_context(
                    offer=offer,
                    user=user,
                    resolved_items=None,
                    subtotal=offer.min_bill_amount,
                )
                serialized["is_eligible_for_me"] = ok
                serialized["eligibility_reason"] = reason
            else:
                serialized["is_eligible_for_me"] = (
                    offer.customer_eligibility_rule in (Offer.ELIGIBILITY_ALL, Offer.ELIGIBILITY_NEW)
                )
                serialized["eligibility_reason"] = (
                    "Available for online booking"
                    if serialized["is_eligible_for_me"]
                    else "Sign in to check personal eligibility"
                )
            available_offers.append(serialized)

        qualified_offers = []
        redeemed_offers = []
        if user:
            cust_offers = CustomerOffer.objects.filter(customer=user).select_related(
                "offer", "source_booking"
            )
            for co in cust_offers:
                co_data = CustomerOfferSerializer(co, context={"request": request}).data
                if co.status == CustomerOffer.STATUS_QUALIFIED:
                    qualified_offers.append(co_data)
                elif co.status == CustomerOffer.STATUS_REDEEMED:
                    redeemed_offers.append(co_data)
                elif co.status == CustomerOffer.STATUS_EXPIRED:
                    expired_offers.append(
                        OfferSerializer(co.offer, context={"request": request}).data
                    )

        return Response(
            {
                "available_offers": available_offers,
                "qualified_offers": qualified_offers,
                "redeemed_offers": redeemed_offers,
                "expired_offers": expired_offers,
            }
        )


class CustomerWalletView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @transaction.atomic
    def get(self, request):
        account = CustomerCreditAccount.objects.select_for_update().get_or_create(
            customer=request.user
        )[0]
        expire_stale_credits(account)

        now = timezone.now()
        expiring_window = now + timedelta(days=30)
        expiring_credits = (
            CreditTransaction.objects.filter(
                account=account,
                transaction_type=CreditTransaction.TYPE_EARNED,
                status=CreditTransaction.STATUS_COMPLETED,
                remaining_amount__gt=Decimal("0.00"),
                expires_at__isnull=False,
                expires_at__lte=expiring_window,
            ).aggregate(total=Sum("remaining_amount"))["total"]
            or Decimal("0.00")
        )

        txs = CreditTransaction.objects.filter(account=account).select_related(
            "booking", "invoice"
        )[:100]
        cfg = LoyaltyConfiguration.get_solo()

        return Response(
            {
                "wallet": CustomerCreditAccountSerializer(account).data,
                "expiring_within_30_days": str(expiring_credits),
                "config": LoyaltyConfigurationSerializer(cfg).data,
                "transactions": CreditTransactionSerializer(txs, many=True).data,
            }
        )


class AdminOfferViewSet(viewsets.ModelViewSet):
    permission_classes = [IsOwner]
    serializer_class = OfferSerializer
    queryset = Offer.objects.prefetch_related(
        "eligible_services",
        "eligible_vehicle_types",
        "trigger_service_categories",
        "trigger_services",
        "customer_qualifications",
    ).all()

    def list(self, request, *args, **kwargs):
        status_filter = request.query_params.get("status")
        qs = self.get_queryset()
        data = OfferSerializer(qs, many=True, context={"request": request}).data
        if status_filter:
            data = [row for row in data if row["lifecycle_status"] == status_filter.upper()]
        return Response(data)

    def perform_create(self, serializer):
        offer = serializer.save()
        AuditLog.objects.create(
            actor=self.request.user,
            action="OFFER_CREATED",
            target_type="Offer",
            target_id=str(offer.id),
            details={"title": offer.title, "offer_type": offer.offer_type},
        )

    def perform_update(self, serializer):
        offer = serializer.save()
        AuditLog.objects.create(
            actor=self.request.user,
            action="OFFER_UPDATED",
            target_type="Offer",
            target_id=str(offer.id),
            details={"title": offer.title, "is_active": offer.is_active},
        )

    @action(detail=False, methods=["get"], url_path="stats")
    def stats(self, request):
        total_offers = Offer.objects.count()
        active_offers = sum(1 for o in Offer.objects.all() if o.lifecycle_status == "ACTIVE")
        total_redemptions = (
            Booking.objects.filter(applied_offer__isnull=False)
            .exclude(status__in=[Booking.STATUS_REJECTED, Booking.STATUS_CANCELLED])
            .count()
        )
        total_offer_discount = (
            Booking.objects.filter(applied_offer__isnull=False)
            .exclude(status__in=[Booking.STATUS_REJECTED, Booking.STATUS_CANCELLED])
            .aggregate(total=Sum("offer_discount_amount"))["total"]
            or Decimal("0.00")
        )
        return Response(
            {
                "total_offers": total_offers,
                "active_offers": active_offers,
                "total_redemptions": total_redemptions,
                "total_offer_discount": str(total_offer_discount),
            }
        )


class AdminLoyaltyConfigView(APIView):
    permission_classes = [IsOwner]

    def get(self, request):
        cfg = LoyaltyConfiguration.get_solo()
        return Response(LoyaltyConfigurationSerializer(cfg).data)

    def patch(self, request):
        cfg = LoyaltyConfiguration.get_solo()
        serializer = LoyaltyConfigurationSerializer(cfg, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        AuditLog.objects.create(
            actor=request.user,
            action="LOYALTY_CONFIG_UPDATED",
            target_type="LoyaltyConfiguration",
            target_id=str(cfg.id),
            details={"fields": list(request.data.keys())},
        )
        return Response(serializer.data)


class AdminCreditAdjustmentView(APIView):
    permission_classes = [IsOwner]

    @transaction.atomic
    def post(self, request):
        customer_id = request.data.get("customer_id")
        amount_raw = request.data.get("amount")
        reason = request.data.get("reason", "").strip()
        if not customer_id or amount_raw is None or not reason:
            return Response(
                {"detail": "customer_id, amount, and reason are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        customer = User.objects.filter(id=customer_id, role=User.ROLE_CUSTOMER).first()
        if not customer:
            return Response({"detail": "Customer not found."}, status=status.HTTP_404_NOT_FOUND)

        amount = Decimal(str(amount_raw)).quantize(Decimal("0.01"))
        account = CustomerCreditAccount.objects.select_for_update().get_or_create(
            customer=customer
        )[0]
        new_balance = account.available_balance + amount
        if new_balance < Decimal("0.00"):
            return Response(
                {"detail": "Adjustment would result in a negative credit balance."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        account.available_balance = new_balance
        if amount > Decimal("0.00"):
            account.lifetime_earned += amount
        account.save(update_fields=["available_balance", "lifetime_earned", "updated_at"])

        tx = CreditTransaction.objects.create(
            account=account,
            customer=customer,
            transaction_type=CreditTransaction.TYPE_ADJUSTMENT,
            status=CreditTransaction.STATUS_COMPLETED,
            amount=amount,
            remaining_amount=max(Decimal("0.00"), amount),
            balance_after=account.available_balance,
            description=f"Owner adjustment: {reason}",
            idempotency_key=f"adj-{customer.id}-{uuid.uuid4().hex[:10]}",
        )
        AuditLog.objects.create(
            actor=request.user,
            action="LOYALTY_CREDIT_ADJUSTED",
            target_type="CustomerCreditAccount",
            target_id=str(account.id),
            details={"customer_email": customer.email, "amount": str(amount), "reason": reason},
        )
        return Response(
            {
                "wallet": CustomerCreditAccountSerializer(account).data,
                "transaction": CreditTransactionSerializer(tx).data,
            },
            status=status.HTTP_200_OK,
        )


class AdminCustomerWalletLookupView(APIView):
    permission_classes = [IsOwnerOrStaff]

    def get(self, request):
        customers = User.objects.filter(role=User.ROLE_CUSTOMER).select_related("credit_account")[:50]
        rows = []
        for u in customers:
            acct = getattr(u, "credit_account", None)
            rows.append(
                {
                    "id": u.id,
                    "email": u.email,
                    "name": u.get_full_name() or u.username,
                    "phone": u.phone,
                    "available_balance": str(acct.available_balance if acct else Decimal("0.00")),
                }
            )
        return Response(rows)
