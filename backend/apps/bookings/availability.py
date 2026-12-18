from datetime import date, datetime, time, timedelta
from django.core.exceptions import ValidationError
from django.utils import timezone
from apps.accounts.models import Staff
from apps.bookings.models import Booking
from apps.operations.models import BlockedSlot, BusinessSettings, ServiceBay


def _parse_hhmm(value: str) -> time:
    parts = value.split(":")
    return time(hour=int(parts[0]), minute=int(parts[1]))


def _times_overlap(start_a: time, end_a: time, start_b: time, end_b: time) -> bool:
    return start_a < end_b and end_a > start_b


def _is_holiday(settings_obj: BusinessSettings, target_date: date) -> bool:
    date_str = target_date.isoformat()
    for item in settings_obj.holidays or []:
        if isinstance(item, str) and item == date_str:
            return True
        if isinstance(item, dict) and item.get("date") == date_str:
            return True
    if BlockedSlot.objects.filter(
        date=target_date,
        start_time__isnull=True,
        service_bay__isnull=True,
    ).exists():
        return True
    return False


def _get_compatible_bays(vehicle_type_slug: str | None) -> list[ServiceBay]:
    bays = list(ServiceBay.objects.filter(is_active=True).prefetch_related("supported_vehicle_types"))
    if not bays:
        return []
    if not vehicle_type_slug:
        return bays
    compatible = []
    for bay in bays:
        supported = [vt.slug for vt in bay.supported_vehicle_types.all()]
        if not supported or vehicle_type_slug in supported:
            compatible.append(bay)
    return compatible


def _staff_available_for_slot(target_date: date, slot_start: time, slot_end: time) -> bool:
    staff_qs = Staff.objects.filter(is_available=True, user__is_active=True)
    if not staff_qs.exists():
        return True  # Solo owner mode when no separate staff roster is configured
    weekday = target_date.weekday()
    for member in staff_qs:
        working_days = member.working_days or [0, 1, 2, 3, 4, 5]
        if weekday not in working_days:
            continue
        if member.shift_start <= slot_start and member.shift_end >= slot_end:
            return True
    return False


def find_available_bay_for_slot(
    target_date: date,
    slot_start: time,
    slot_end: time,
    vehicle_type_slug: str | None = None,
    exclude_booking_id=None,
) -> tuple[bool, ServiceBay | None]:
    settings_obj = BusinessSettings.get_solo()
    today = timezone.localdate()
    max_advance = int((settings_obj.booking_rules or {}).get("max_advance_days", 30))

    if target_date < today or target_date > today + timedelta(days=max_advance):
        return False, None

    if target_date == today:
        now_local = timezone.localtime()
        lead = timedelta(minutes=settings_obj.booking_lead_time_minutes)
        slot_dt = timezone.make_aware(datetime.combine(target_date, slot_start))
        if slot_dt < now_local + lead:
            return False, None

    weekday_key = str(target_date.weekday())
    day_cfg = (settings_obj.opening_hours or {}).get(weekday_key)
    if not day_cfg or day_cfg.get("is_closed"):
        return False, None

    open_t = _parse_hhmm(day_cfg["open"])
    close_t = _parse_hhmm(day_cfg["close"])
    if slot_start < open_t or slot_end > close_t or slot_start >= slot_end:
        return False, None

    if _is_holiday(settings_obj, target_date):
        return False, None

    # Global time-range block (not bound to a specific bay)
    global_blocks = BlockedSlot.objects.filter(
        date=target_date,
        service_bay__isnull=True,
        start_time__isnull=False,
    )
    for blk in global_blocks:
        blk_end = blk.end_time or close_t
        if _times_overlap(slot_start, slot_end, blk.start_time, blk_end):
            return False, None

    if not _staff_available_for_slot(target_date, slot_start, slot_end):
        return False, None

    active_qs = Booking.objects.filter(
        scheduled_date=target_date,
        status__in=Booking.ACTIVE_SLOT_STATUSES,
    )
    if exclude_booking_id:
        active_qs = active_qs.exclude(id=exclude_booking_id)

    overlapping_bookings = [
        b for b in active_qs if _times_overlap(slot_start, slot_end, b.start_time, b.end_time)
    ]

    compatible_bays = _get_compatible_bays(vehicle_type_slug)
    if compatible_bays:
        bay_blocks = BlockedSlot.objects.filter(date=target_date, service_bay__in=compatible_bays)
        for bay in compatible_bays:
            # Check if bay is blocked
            bay_blocked = False
            for blk in bay_blocks:
                if blk.service_bay_id != bay.id:
                    continue
                if blk.start_time is None:
                    bay_blocked = True
                    break
                blk_end = blk.end_time or close_t
                if _times_overlap(slot_start, slot_end, blk.start_time, blk_end):
                    bay_blocked = True
                    break
            if bay_blocked:
                continue

            # Check if bay already has an overlapping booking
            bay_taken = any(b.assigned_bay_id == bay.id for b in overlapping_bookings)
            if not bay_taken:
                # Also enforce global cap if fewer bays than max_concurrent_bookings aren't exceeded
                return True, bay

        return False, None

    # Fallback capacity mode when no ServiceBays are configured
    if len(overlapping_bookings) >= settings_obj.max_concurrent_bookings:
        return False, None
    return True, None


def get_available_slots_for_date(
    target_date: date,
    duration_minutes: int,
    vehicle_type_slug: str | None = None,
) -> dict:
    settings_obj = BusinessSettings.get_solo()
    weekday_key = str(target_date.weekday())
    day_cfg = (settings_obj.opening_hours or {}).get(weekday_key)

    if not day_cfg or day_cfg.get("is_closed") or _is_holiday(settings_obj, target_date):
        return {
            "date": target_date.isoformat(),
            "is_closed": True,
            "slots": [],
        }

    open_t = _parse_hhmm(day_cfg["open"])
    close_t = _parse_hhmm(day_cfg["close"])
    interval = max(15, int(settings_obj.slot_interval_minutes or 30))
    duration = max(15, int(duration_minutes or 30))

    cursor_dt = datetime.combine(target_date, open_t)
    close_dt = datetime.combine(target_date, close_t)
    slots = []

    now_local = timezone.localtime()
    today = now_local.date()
    lead = timedelta(minutes=settings_obj.booking_lead_time_minutes)
    compatible_bays = _get_compatible_bays(vehicle_type_slug)
    total_bays = max(1, len(compatible_bays)) if compatible_bays else max(1, settings_obj.max_concurrent_bookings)

    while cursor_dt + timedelta(minutes=duration) <= close_dt:
        slot_start = cursor_dt.time()
        slot_end = (cursor_dt + timedelta(minutes=duration)).time()
        if target_date == today:
            slot_dt = timezone.make_aware(datetime.combine(target_date, slot_start))
            if slot_dt < now_local + lead:
                cursor_dt += timedelta(minutes=interval)
                continue
        available, bay = find_available_bay_for_slot(
            target_date=target_date,
            slot_start=slot_start,
            slot_end=slot_end,
            vehicle_type_slug=vehicle_type_slug,
        )
        slots.append(
            {
                "start_time": slot_start.strftime("%H:%M"),
                "end_time": slot_end.strftime("%H:%M"),
                "bay_name": bay.name if (available and bay) else ("Standard Bay" if available else "Booked"),
                "status": "available" if available else "booked",
                "is_available": available,
                "remaining_bays": 1 if available else 0,
            }
        )
        cursor_dt += timedelta(minutes=interval)

    return {
        "date": target_date.isoformat(),
        "is_closed": False,
        "duration_minutes": duration,
        "slots": slots,
    }


def reserve_bay_or_raise(
    target_date: date,
    slot_start: time,
    duration_minutes: int,
    vehicle_type_slug: str | None = None,
    exclude_booking_id=None,
) -> tuple[time, ServiceBay | None]:
    end_dt = datetime.combine(target_date, slot_start) + timedelta(minutes=duration_minutes)
    if end_dt.date() != target_date:
        raise ValidationError("Selected appointment extends past midnight.")
    slot_end = end_dt.time()

    # Lock bays and active bookings for this date within the caller's transaction.atomic()
    list(ServiceBay.objects.select_for_update().filter(is_active=True))
    list(
        Booking.objects.select_for_update().filter(
            scheduled_date=target_date,
            status__in=Booking.ACTIVE_SLOT_STATUSES,
        )
    )

    available, bay = find_available_bay_for_slot(
        target_date=target_date,
        slot_start=slot_start,
        slot_end=slot_end,
        vehicle_type_slug=vehicle_type_slug,
        exclude_booking_id=exclude_booking_id,
    )
    if not available:
        raise ValidationError(
            "Selected time slot is no longer available. Please choose another slot."
        )
    return slot_end, bay
