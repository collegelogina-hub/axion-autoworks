from decimal import Decimal
import uuid
from django.core.validators import MinValueValidator
from django.db import models
from django.utils import timezone
from apps.operations.validators import validate_image_file


class Offer(models.Model):
    TYPE_PERCENTAGE = "PERCENTAGE"
    TYPE_FIXED = "FIXED_AMOUNT"
    TYPE_FIRST_SERVICE = "FIRST_SERVICE_REWARD"
    TYPE_NEXT_SERVICE = "NEXT_SERVICE_DISCOUNT"
    TYPE_LOYALTY = "LOYALTY_REWARD"
    TYPE_CAMPAIGN = "CAMPAIGN"
    OFFER_TYPE_CHOICES = [
        (TYPE_PERCENTAGE, "Percentage Discount"),
        (TYPE_FIXED, "Fixed Amount Discount"),
        (TYPE_FIRST_SERVICE, "First Service Reward"),
        (TYPE_NEXT_SERVICE, "Next Service Discount"),
        (TYPE_LOYALTY, "Customer Loyalty Reward"),
        (TYPE_CAMPAIGN, "Promotional Campaign"),
    ]

    DISCOUNT_PERCENTAGE = "PERCENTAGE"
    DISCOUNT_FIXED = "FIXED"
    DISCOUNT_CHOICES = [
        (DISCOUNT_PERCENTAGE, "Percentage (%)"),
        (DISCOUNT_FIXED, "Fixed Amount"),
    ]

    ELIGIBILITY_ALL = "ALL"
    ELIGIBILITY_NEW = "NEW_CUSTOMERS"
    ELIGIBILITY_RETURNING = "RETURNING_CUSTOMERS"
    ELIGIBILITY_QUALIFIED = "QUALIFIED_ONLY"
    ELIGIBILITY_CHOICES = [
        (ELIGIBILITY_ALL, "All Customers"),
        (ELIGIBILITY_NEW, "New Customers (First Booking)"),
        (ELIGIBILITY_RETURNING, "Returning Customers"),
        (ELIGIBILITY_QUALIFIED, "Qualified Customers Only"),
    ]

    title = models.CharField(max_length=160)
    slug = models.SlugField(max_length=160, unique=True)
    description = models.TextField()
    image = models.ImageField(
        upload_to="offers/",
        blank=True,
        null=True,
        validators=[validate_image_file],
    )
    image_url = models.CharField(max_length=500, blank=True)

    offer_type = models.CharField(
        max_length=32,
        choices=OFFER_TYPE_CHOICES,
        default=TYPE_PERCENTAGE,
        db_index=True,
    )
    discount_type = models.CharField(
        max_length=20,
        choices=DISCOUNT_CHOICES,
        default=DISCOUNT_PERCENTAGE,
    )
    discount_value = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    min_bill_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    max_discount_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(Decimal("0.00"))],
    )

    start_at = models.DateTimeField(db_index=True)
    end_at = models.DateTimeField(db_index=True)
    is_active = models.BooleanField(default=True, db_index=True)

    total_usage_limit = models.PositiveIntegerField(null=True, blank=True)
    times_used = models.PositiveIntegerField(default=0)
    per_customer_limit = models.PositiveIntegerField(default=1)
    qualification_validity_days = models.PositiveIntegerField(
        null=True,
        blank=True,
        help_text="Days after qualification that the customer can redeem this offer (e.g. 30).",
    )

    customer_eligibility_rule = models.CharField(
        max_length=32,
        choices=ELIGIBILITY_CHOICES,
        default=ELIGIBILITY_ALL,
    )

    eligible_services = models.ManyToManyField(
        "catalog.Service",
        blank=True,
        related_name="offers",
    )
    eligible_vehicle_types = models.ManyToManyField(
        "catalog.VehicleType",
        blank=True,
        related_name="offers",
    )

    # Trigger configuration for automatic qualification (e.g. First Wash -> Next Wash 30% Off)
    trigger_service_categories = models.ManyToManyField(
        "catalog.ServiceCategory",
        blank=True,
        related_name="trigger_offers",
        help_text="Categories whose first completed & paid service qualifies a customer for the reward offer.",
    )
    trigger_services = models.ManyToManyField(
        "catalog.Service",
        blank=True,
        related_name="trigger_for_offers",
    )
    auto_unlock_offer = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="unlocked_by_offers",
        help_text="Optional offer automatically assigned to the customer when this qualifying rule triggers.",
    )
    require_paid_for_trigger = models.BooleanField(default=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    @property
    def lifecycle_status(self) -> str:
        if not self.is_active:
            return "INACTIVE"
        now = timezone.now()
        if now < self.start_at:
            return "SCHEDULED"
        if now > self.end_at:
            return "EXPIRED"
        return "ACTIVE"

    def __str__(self) -> str:
        return f"{self.title} ({self.offer_type})"


class CustomerOffer(models.Model):
    STATUS_QUALIFIED = "QUALIFIED"
    STATUS_REDEEMED = "REDEEMED"
    STATUS_EXPIRED = "EXPIRED"
    STATUS_CHOICES = [
        (STATUS_QUALIFIED, "Qualified"),
        (STATUS_REDEEMED, "Redeemed"),
        (STATUS_EXPIRED, "Expired"),
    ]

    customer = models.ForeignKey(
        "accounts.User",
        on_delete=models.CASCADE,
        related_name="customer_offers",
    )
    offer = models.ForeignKey(
        Offer,
        on_delete=models.CASCADE,
        related_name="customer_qualifications",
    )
    source_booking = models.ForeignKey(
        "bookings.Booking",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="triggered_customer_offers",
    )
    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default=STATUS_QUALIFIED,
        db_index=True,
    )
    qualified_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(null=True, blank=True, db_index=True)
    redeemed_at = models.DateTimeField(null=True, blank=True)
    times_used = models.PositiveIntegerField(default=0)
    message = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["-qualified_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["customer", "offer", "source_booking"],
                name="unique_customer_offer_per_source_booking",
            )
        ]

    def __str__(self) -> str:
        return f"{self.customer.email} -> {self.offer.title} ({self.status})"


class LoyaltyConfiguration(models.Model):
    is_enabled = models.BooleanField(default=True)
    spend_unit_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("100.00"),
        validators=[MinValueValidator(Decimal("1.00"))],
        help_text="Eligible spend amount per earning unit (e.g. 100 = per ₹100).",
    )
    credits_per_unit = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("5.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
        help_text="Credits earned per spend unit (e.g. 5 credits per ₹100).",
    )
    credit_monetary_value = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("1.00"),
        validators=[MinValueValidator(Decimal("0.01"))],
        help_text="Discount value of 1 credit in garage currency (e.g. 1.00 = ₹1).",
    )
    eligible_services = models.ManyToManyField(
        "catalog.Service",
        blank=True,
        related_name="loyalty_eligible_configs",
        help_text="Leave empty to allow credit earning across all active services.",
    )
    min_qualifying_transaction = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    max_redemption_percent = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal("20.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
        help_text="Maximum percentage of eligible bill payable via credits (e.g. 20%).",
    )
    max_credits_per_transaction = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    min_redemption_balance = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    credit_expiry_days = models.PositiveIntegerField(
        null=True,
        blank=True,
        default=365,
        help_text="Days before earned credits expire (blank = never).",
    )
    allow_combine_with_offers = models.BooleanField(default=True)
    earn_on_discounted_bills = models.BooleanField(default=True)
    earn_on_taxes = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Loyalty Configuration"
        verbose_name_plural = "Loyalty Configuration"

    @classmethod
    def get_solo(cls) -> "LoyaltyConfiguration":
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def to_snapshot(self) -> dict:
        return {
            "is_enabled": self.is_enabled,
            "spend_unit_amount": str(self.spend_unit_amount),
            "credits_per_unit": str(self.credits_per_unit),
            "credit_monetary_value": str(self.credit_monetary_value),
            "min_qualifying_transaction": str(self.min_qualifying_transaction),
            "max_redemption_percent": str(self.max_redemption_percent),
            "max_credits_per_transaction": (
                str(self.max_credits_per_transaction)
                if self.max_credits_per_transaction is not None
                else None
            ),
            "min_redemption_balance": str(self.min_redemption_balance),
            "credit_expiry_days": self.credit_expiry_days,
            "allow_combine_with_offers": self.allow_combine_with_offers,
            "earn_on_discounted_bills": self.earn_on_discounted_bills,
            "earn_on_taxes": self.earn_on_taxes,
        }

    def __str__(self) -> str:
        return f"LoyaltyConfig ({self.credits_per_unit} credits / {self.spend_unit_amount})"


class CustomerCreditAccount(models.Model):
    customer = models.OneToOneField(
        "accounts.User",
        on_delete=models.CASCADE,
        related_name="credit_account",
    )
    available_balance = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00")
    )
    reserved_balance = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00")
    )
    lifetime_earned = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00")
    )
    lifetime_redeemed = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00")
    )
    updated_at = models.DateTimeField(auto_now=True)

    @classmethod
    def get_for_customer(cls, user) -> "CustomerCreditAccount":
        obj, _ = cls.objects.get_or_create(customer=user)
        return obj

    def __str__(self) -> str:
        return f"Wallet<{self.customer.email}>: {self.available_balance}"


class CreditTransaction(models.Model):
    TYPE_EARNED = "EARNED"
    TYPE_REDEEMED = "REDEEMED"
    TYPE_EXPIRED = "EXPIRED"
    TYPE_REVERSED = "REVERSED"
    TYPE_ADJUSTMENT = "ADJUSTMENT"
    TYPE_CHOICES = [
        (TYPE_EARNED, "Earned"),
        (TYPE_REDEEMED, "Redeemed"),
        (TYPE_EXPIRED, "Expired"),
        (TYPE_REVERSED, "Reversed"),
        (TYPE_ADJUSTMENT, "Adjustment"),
    ]

    STATUS_COMPLETED = "COMPLETED"
    STATUS_PENDING = "PENDING"
    STATUS_CANCELLED = "CANCELLED"
    STATUS_CHOICES = [
        (STATUS_COMPLETED, "Completed"),
        (STATUS_PENDING, "Pending"),
        (STATUS_CANCELLED, "Cancelled"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    account = models.ForeignKey(
        CustomerCreditAccount,
        on_delete=models.CASCADE,
        related_name="transactions",
    )
    customer = models.ForeignKey(
        "accounts.User",
        on_delete=models.CASCADE,
        related_name="credit_transactions",
    )
    transaction_type = models.CharField(max_length=20, choices=TYPE_CHOICES, db_index=True)
    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default=STATUS_COMPLETED, db_index=True
    )
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    remaining_amount = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00")
    )
    balance_after = models.DecimalField(max_digits=12, decimal_places=2)
    booking = models.ForeignKey(
        "bookings.Booking",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="credit_transactions",
    )
    invoice = models.ForeignKey(
        "billing.Invoice",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="credit_transactions",
    )
    expires_at = models.DateTimeField(null=True, blank=True, db_index=True)
    description = models.CharField(max_length=255)
    idempotency_key = models.CharField(max_length=140, unique=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.transaction_type} {self.amount} ({self.customer.email})"


class CreditReservation(models.Model):
    STATUS_RESERVED = "RESERVED"
    STATUS_CONFIRMED = "CONFIRMED"
    STATUS_RELEASED = "RELEASED"
    STATUS_REVERSED = "REVERSED"
    STATUS_CHOICES = [
        (STATUS_RESERVED, "Reserved"),
        (STATUS_CONFIRMED, "Confirmed"),
        (STATUS_RELEASED, "Released"),
        (STATUS_REVERSED, "Reversed"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    account = models.ForeignKey(
        CustomerCreditAccount,
        on_delete=models.CASCADE,
        related_name="reservations",
    )
    booking = models.OneToOneField(
        "bookings.Booking",
        on_delete=models.CASCADE,
        related_name="credit_reservation",
    )
    credits_reserved = models.DecimalField(max_digits=12, decimal_places=2)
    discount_value = models.DecimalField(max_digits=12, decimal_places=2)
    status = models.CharField(
        max_length=20, choices=STATUS_CHOICES, default=STATUS_RESERVED, db_index=True
    )
    expires_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    def __str__(self) -> str:
        return f"Reservation {self.credits_reserved} for {self.booking.booking_reference} ({self.status})"
