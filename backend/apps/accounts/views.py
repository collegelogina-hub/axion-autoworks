import secrets
from django.core.cache import cache
from django.db import transaction
from rest_framework import permissions, status, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenRefreshView
from apps.accounts.models import CustomerProfile, Staff, User
from apps.accounts.permissions import IsOwner
from apps.accounts.serializers import (
    AdminStaffCreateSerializer,
    LoginSerializer,
    ProfileUpdateSerializer,
    RegisterSerializer,
    StaffSummarySerializer,
    UserSerializer,
)
from apps.operations.models import AuditLog, ServiceBay


class RegisterView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_scope = "register"

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        refresh = RefreshToken.for_user(user)
        return Response(
            {
                "user": UserSerializer(user).data,
                "access": str(refresh.access_token),
                "refresh": str(refresh),
            },
            status=status.HTTP_201_CREATED,
        )


class LoginView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_scope = "login"

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        return Response(
            {
                "user": UserSerializer(data["user"]).data,
                "access": data["access"],
                "refresh": data["refresh"],
            },
            status=status.HTTP_200_OK,
        )


class LogoutView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        refresh_token = request.data.get("refresh")
        if refresh_token:
            try:
                token = RefreshToken(refresh_token)
                token.blacklist()
            except Exception:
                pass
        return Response({"detail": "Logged out."}, status=status.HTTP_200_OK)


class RefreshView(TokenRefreshView):
    permission_classes = [permissions.AllowAny]


class MeView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user).data)

    def patch(self, request):
        serializer = ProfileUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user = request.user

        for field in ("first_name", "last_name", "phone"):
            if field in data:
                setattr(user, field, data[field].strip())
        user.save(update_fields=["first_name", "last_name", "phone"])

        profile, _ = CustomerProfile.objects.get_or_create(user=user)
        for field in (
            "address",
            "pickup_notes",
            "preferred_contact",
            "whatsapp_phone",
            "whatsapp_opt_in",
            "maintenance_reminders_enabled",
        ):
            if field in data:
                setattr(profile, field, data[field])
        profile.save()

        return Response(UserSerializer(user).data)


class AdminStaffViewSet(viewsets.ModelViewSet):
    permission_classes = [IsOwner]
    queryset = Staff.objects.select_related("user", "assigned_bay").all()
    serializer_class = StaffSummarySerializer

    def list(self, request, *args, **kwargs):
        items = []
        for staff in self.get_queryset():
            row = StaffSummarySerializer(staff).data
            row["email"] = staff.user.email
            row["role"] = staff.user.role
            row["phone"] = staff.user.phone
            row["is_active"] = staff.user.is_active
            items.append(row)
        return Response(items)

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        serializer = AdminStaffCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        email = data["email"]
        base_username = email.split("@")[0][:24]
        username = base_username
        counter = 1
        while User.objects.filter(username=username).exists():
            username = f"{base_username}_{counter}"
            counter += 1

        user = User.objects.create_user(
            username=username,
            email=email,
            first_name=data["first_name"],
            last_name=data.get("last_name", ""),
            phone=data.get("phone", ""),
            password=data["password"],
            role=data["role"],
        )
        bay = None
        if data.get("assigned_bay"):
            bay = ServiceBay.objects.filter(id=data["assigned_bay"]).first()

        staff = Staff.objects.create(
            user=user,
            display_name=data["display_name"],
            specialty=data.get("specialty", ""),
            assigned_bay=bay,
            working_days=data.get("working_days", [0, 1, 2, 3, 4, 5]),
            shift_start=data.get("shift_start", "09:00"),
            shift_end=data.get("shift_end", "19:00"),
            is_available=data.get("is_available", True),
            can_manage_bookings=data.get("can_manage_bookings", True),
            can_manage_catalog=data.get("can_manage_catalog", False),
            can_manage_settings=data.get("can_manage_settings", False),
        )
        AuditLog.objects.create(
            actor=request.user,
            action="STAFF_CREATED",
            target_type="Staff",
            target_id=str(staff.id),
            details={"email": email, "role": data["role"]},
        )
        res = StaffSummarySerializer(staff).data
        res["email"] = user.email
        res["role"] = user.role
        res["phone"] = user.phone
        res["is_active"] = user.is_active
        return Response(res, status=status.HTTP_201_CREATED)

    def perform_destroy(self, instance):
        user = instance.user
        AuditLog.objects.create(
            actor=self.request.user,
            action="STAFF_DEACTIVATED",
            target_type="Staff",
            target_id=str(instance.id),
            details={"email": user.email},
        )
        user.is_active = False
        user.save(update_fields=["is_active"])
        instance.is_available = False
        instance.save(update_fields=["is_available"])


class OtpRequestView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_scope = "login"

    def post(self, request):
        raw_phone = str(request.data.get("phone", "")).strip()
        digits = "".join(ch for ch in raw_phone if ch.isdigit())
        if len(digits) < 10:
            return Response(
                {"detail": "Please enter a valid 10-digit mobile number."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        norm_phone = digits[-10:]
        otp = f"{secrets.randbelow(900000) + 100000}"
        cache.set(f"axion_otp:{norm_phone}", otp, timeout=300)
        return Response(
            {
                "detail": "Verification OTP sent.",
                "phone": norm_phone,
                "dev_otp": otp,
            },
            status=status.HTTP_200_OK,
        )


class OtpVerifyView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_scope = "login"

    def post(self, request):
        raw_phone = str(request.data.get("phone", "")).strip()
        otp = str(request.data.get("code") or request.data.get("otp") or "").strip()
        first_name = str(request.data.get("name") or request.data.get("first_name") or "").strip()
        digits = "".join(ch for ch in raw_phone if ch.isdigit())
        if len(digits) < 10 or len(otp) != 6:
            return Response(
                {"detail": "Valid 10-digit mobile number and 6-digit OTP are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        norm_phone = digits[-10:]
        expected = cache.get(f"axion_otp:{norm_phone}")
        if not expected or expected != otp:
            return Response(
                {"detail": "Invalid or expired OTP code."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        cache.delete(f"axion_otp:{norm_phone}")

        user = User.objects.filter(phone__endswith=norm_phone, is_active=True).first()
        if not user:
            with transaction.atomic():
                uname = f"driver_{norm_phone}"
                email = f"{norm_phone}@phone.axion.local"
                user = User.objects.create_user(
                    username=uname,
                    email=email,
                    password=secrets.token_urlsafe(16),
                    first_name=first_name or "Driver",
                    phone=norm_phone,
                    role=User.Role.CUSTOMER,
                )
                CustomerProfile.objects.get_or_create(user=user, defaults={"whatsapp_phone": norm_phone})

        refresh = RefreshToken.for_user(user)
        return Response(
            {
                "user": UserSerializer(user).data,
                "access": str(refresh.access_token),
                "refresh": str(refresh),
            },
            status=status.HTTP_200_OK,
        )


class PasswordResetRequestView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_scope = "login"

    def post(self, request):
        identifier = str(request.data.get("identifier", "")).strip()
        if not identifier:
            return Response(
                {"detail": "Please enter your registered email or mobile number."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        digits = "".join(ch for ch in identifier if ch.isdigit())
        user = User.objects.filter(email__iexact=identifier, is_active=True).first()
        if not user and len(digits) >= 10:
            user = User.objects.filter(phone__endswith=digits[-10:], is_active=True).first()
        if not user:
            return Response(
                {"detail": "No active account found for that email or mobile number."},
                status=status.HTTP_404_NOT_FOUND,
            )
        otp = f"{secrets.randbelow(900000) + 100000}"
        cache.set(f"axion_reset:{user.id}", otp, timeout=600)
        return Response(
            {
                "detail": "Password reset code generated.",
                "dev_otp": otp,
            },
            status=status.HTTP_200_OK,
        )


class PasswordResetConfirmView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_scope = "login"

    def post(self, request):
        identifier = str(request.data.get("identifier", "")).strip()
        otp = str(request.data.get("otp", "")).strip()
        new_password = str(request.data.get("new_password", ""))
        if not identifier or len(otp) != 6 or len(new_password) < 8:
            return Response(
                {"detail": "Identifier, 6-digit OTP, and password (min 8 chars) are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        digits = "".join(ch for ch in identifier if ch.isdigit())
        user = User.objects.filter(email__iexact=identifier, is_active=True).first()
        if not user and len(digits) >= 10:
            user = User.objects.filter(phone__endswith=digits[-10:], is_active=True).first()
        if not user:
            return Response({"detail": "Account not found."}, status=status.HTTP_404_NOT_FOUND)
        expected = cache.get(f"axion_reset:{user.id}")
        if not expected or expected != otp:
            return Response(
                {"detail": "Invalid or expired reset code."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        cache.delete(f"axion_reset:{user.id}")
        user.set_password(new_password)
        user.save(update_fields=["password"])
        return Response({"detail": "Password updated successfully. You can now sign in."})
