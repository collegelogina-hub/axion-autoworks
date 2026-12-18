from rest_framework.permissions import BasePermission
from apps.accounts.models import User


class IsOwner(BasePermission):
    """Allows access only to the garage owner or superuser."""

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.is_garage_owner)


class IsOwnerOrStaff(BasePermission):
    """Allows access to authenticated garage staff (Owner, Manager, Technician)."""

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.is_garage_staff)


class CanManageBookings(BasePermission):
    """Owner/Manager always allowed; Technicians allowed if staff_profile.can_manage_bookings."""

    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated and user.is_garage_staff):
            return False
        if user.is_garage_owner or user.role == User.ROLE_MANAGER:
            return True
        staff = getattr(user, "staff_profile", None)
        return bool(staff and staff.can_manage_bookings)


class CanManageCatalog(BasePermission):
    """Owner/Manager or staff explicitly granted catalog permission."""

    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated and user.is_garage_staff):
            return False
        if user.is_garage_owner or user.role == User.ROLE_MANAGER:
            return True
        staff = getattr(user, "staff_profile", None)
        return bool(staff and staff.can_manage_catalog)


class CanManageSettings(BasePermission):
    """Owner or staff explicitly granted settings permission."""

    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated and user.is_garage_staff):
            return False
        if user.is_garage_owner:
            return True
        staff = getattr(user, "staff_profile", None)
        return bool(staff and staff.can_manage_settings)
