from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    ROLE_OWNER = "OWNER"
    ROLE_MANAGER = "MANAGER"
    ROLE_TECHNICIAN = "TECHNICIAN"
    ROLE_CUSTOMER = "CUSTOMER"

    ROLE_CHOICES = [
        (ROLE_OWNER, "Owner"),
        (ROLE_MANAGER, "Manager"),
        (ROLE_TECHNICIAN, "Technician"),
        (ROLE_CUSTOMER, "Customer"),
    ]

    email = models.EmailField(unique=True)
    phone = models.CharField(max_length=24, blank=True, db_index=True)
    role = models.CharField(
        max_length=20,
        choices=ROLE_CHOICES,
        default=ROLE_CUSTOMER,
        db_index=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    @property
    def is_garage_staff(self) -> bool:
        return self.is_superuser or self.role in (
            self.ROLE_OWNER,
            self.ROLE_MANAGER,
            self.ROLE_TECHNICIAN,
        )

    @property
    def is_garage_owner(self) -> bool:
        return self.is_superuser or self.role == self.ROLE_OWNER

    def __str__(self) -> str:
        return f"{self.get_full_name() or self.username} ({self.role})"


class CustomerProfile(models.Model):
    CONTACT_EMAIL = "EMAIL"
    CONTACT_PHONE = "PHONE"
    CONTACT_CHOICES = [
        (CONTACT_EMAIL, "Email"),
        (CONTACT_PHONE, "Phone"),
    ]

    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name="customer_profile",
    )
    address = models.TextField(blank=True)
    pickup_notes = models.TextField(blank=True)
    preferred_contact = models.CharField(
        max_length=16,
        choices=CONTACT_CHOICES,
        default=CONTACT_EMAIL,
    )
    whatsapp_phone = models.CharField(max_length=24, blank=True)
    whatsapp_opt_in = models.BooleanField(default=True)
    maintenance_reminders_enabled = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self) -> str:
        return f"CustomerProfile<{self.user.email}>"


class Staff(models.Model):
    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name="staff_profile",
    )
    display_name = models.CharField(max_length=120)
    specialty = models.CharField(max_length=160, blank=True)
    assigned_bay = models.ForeignKey(
        "operations.ServiceBay",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="staff_members",
    )
    working_days = models.JSONField(default=list, help_text="0=Mon .. 6=Sun")
    shift_start = models.TimeField(default="09:00")
    shift_end = models.TimeField(default="19:00")
    is_available = models.BooleanField(default=True)
    can_manage_bookings = models.BooleanField(default=True)
    can_manage_catalog = models.BooleanField(default=False)
    can_manage_settings = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name_plural = "Staff"
        ordering = ["display_name"]

    def __str__(self) -> str:
        return f"{self.display_name} ({self.user.role})"
