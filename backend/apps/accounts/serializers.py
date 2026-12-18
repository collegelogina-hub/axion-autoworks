from django.contrib.auth import authenticate
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers
from rest_framework_simplejwt.tokens import RefreshToken
from apps.accounts.models import CustomerProfile, Staff, User


class CustomerProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = CustomerProfile
        fields = [
            "address",
            "pickup_notes",
            "preferred_contact",
            "whatsapp_phone",
            "whatsapp_opt_in",
            "maintenance_reminders_enabled",
            "updated_at",
        ]
        read_only_fields = ["updated_at"]


class StaffSummarySerializer(serializers.ModelSerializer):
    assigned_bay_name = serializers.CharField(
        source="assigned_bay.name", read_only=True, default=None
    )

    class Meta:
        model = Staff
        fields = [
            "id",
            "display_name",
            "specialty",
            "assigned_bay",
            "assigned_bay_name",
            "working_days",
            "shift_start",
            "shift_end",
            "is_available",
            "can_manage_bookings",
            "can_manage_catalog",
            "can_manage_settings",
        ]


class UserSerializer(serializers.ModelSerializer):
    customer_profile = CustomerProfileSerializer(read_only=True)
    staff_profile = StaffSummarySerializer(read_only=True)

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "phone",
            "role",
            "is_active",
            "created_at",
            "customer_profile",
            "staff_profile",
        ]
        read_only_fields = ["id", "role", "is_active", "created_at"]


class RegisterSerializer(serializers.Serializer):
    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    email = serializers.EmailField()
    phone = serializers.CharField(max_length=24)
    password = serializers.CharField(write_only=True, min_length=8)

    def validate_email(self, value):
        email = value.strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return email

    def validate_password(self, value):
        validate_password(value)
        return value

    def create(self, validated_data):
        email = validated_data["email"]
        base_username = email.split("@")[0][:24]
        username = base_username
        counter = 1
        while User.objects.filter(username=username).exists():
            username = f"{base_username}_{counter}"
            counter += 1

        user = User.objects.create_user(
            username=username,
            email=email,
            first_name=validated_data["first_name"].strip(),
            last_name=validated_data.get("last_name", "").strip(),
            phone=validated_data["phone"].strip(),
            password=validated_data["password"],
            role=User.ROLE_CUSTOMER,
        )
        CustomerProfile.objects.create(user=user)
        return user


class LoginSerializer(serializers.Serializer):
    identifier = serializers.CharField(
        help_text="Email address or username"
    )
    password = serializers.CharField(write_only=True)

    def validate(self, attrs):
        identifier = attrs.get("identifier", "").strip()
        password = attrs.get("password", "")
        user = None

        if "@" in identifier:
            matched = User.objects.filter(email__iexact=identifier).first()
            if matched:
                user = authenticate(username=matched.username, password=password)
        else:
            user = authenticate(username=identifier, password=password)

        if not user:
            raise serializers.ValidationError("Invalid credentials.")
        if not user.is_active:
            raise serializers.ValidationError("This account has been disabled.")

        refresh = RefreshToken.for_user(user)
        return {
            "user": user,
            "access": str(refresh.access_token),
            "refresh": str(refresh),
        }


class ProfileUpdateSerializer(serializers.Serializer):
    first_name = serializers.CharField(max_length=150, required=False)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    phone = serializers.CharField(max_length=24, required=False)
    address = serializers.CharField(required=False, allow_blank=True)
    pickup_notes = serializers.CharField(required=False, allow_blank=True)
    preferred_contact = serializers.ChoiceField(
        choices=CustomerProfile.CONTACT_CHOICES, required=False
    )
    whatsapp_phone = serializers.CharField(max_length=24, required=False, allow_blank=True)
    whatsapp_opt_in = serializers.BooleanField(required=False)
    maintenance_reminders_enabled = serializers.BooleanField(required=False)


class AdminStaffCreateSerializer(serializers.Serializer):
    email = serializers.EmailField()
    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    phone = serializers.CharField(max_length=24, required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, min_length=8)
    role = serializers.ChoiceField(
        choices=[User.ROLE_MANAGER, User.ROLE_TECHNICIAN]
    )
    display_name = serializers.CharField(max_length=120)
    specialty = serializers.CharField(max_length=160, required=False, allow_blank=True)
    assigned_bay = serializers.IntegerField(required=False, allow_null=True)
    working_days = serializers.ListField(
        child=serializers.IntegerField(min_value=0, max_value=6),
        required=False,
    )
    shift_start = serializers.TimeField(required=False)
    shift_end = serializers.TimeField(required=False)
    is_available = serializers.BooleanField(required=False, default=True)
    can_manage_bookings = serializers.BooleanField(required=False, default=True)
    can_manage_catalog = serializers.BooleanField(required=False, default=False)
    can_manage_settings = serializers.BooleanField(required=False, default=False)

    def validate_email(self, value):
        email = value.strip().lower()
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError("A user with this email already exists.")
        return email

    def validate_password(self, value):
        validate_password(value)
        return value
