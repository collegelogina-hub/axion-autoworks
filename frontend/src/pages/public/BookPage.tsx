import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  Copy,
  Gift,
  Plus,
  Search,
  X,
} from "lucide-react";
import { apiRequest, ApiError } from "../../api/client";
import { PREMIUM_EASE } from "../../components/MotionPrimitives";
import { VehicleIcon } from "../../components/VehicleIcon";
import {
  enableMobilePushAlerts,
  isIosBrowserWithoutPush,
  isPushSupported,
} from "../../utils/pushNotifications";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/SettingsContext";
import type {
  AvailabilityResponse,
  Booking,
  CheckoutPreviewResponse,
  PaymentMethod,
  Service,
  Vehicle,
} from "../../types";

const QUICK_STEPS = [
  { num: 1, label: "Vehicle" },
  { num: 2, label: "Service" },
  { num: 3, label: "Date & Time" },
  { num: 4, label: "Confirm" },
];

type CategoryTileId = "car-service" | "bike-service" | "car-wash" | "bike-wash";

const CATEGORY_TILES: {
  id: CategoryTileId;
  title: string;
  vehicleSlug: string;
  isWash: boolean;
  image: string;
}[] = [
  {
    id: "car-service",
    title: "Car Service",
    vehicleSlug: "car",
    isWash: false,
    image: "/images/hero-mechanic-bay.jpg",
  },
  {
    id: "bike-service",
    title: "Bike Service",
    vehicleSlug: "bike",
    isWash: false,
    image: "/images/service-bike.jpg",
  },
  {
    id: "car-wash",
    title: "Car Washing",
    vehicleSlug: "car",
    isWash: true,
    image: "/images/service-wash.jpg",
  },
  {
    id: "bike-wash",
    title: "Bike Washing",
    vehicleSlug: "bike",
    isWash: true,
    image: "/images/service-detailing.jpg",
  },
];

function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatSlot12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.slice(0, 5).split(":");
  const h = Number(hStr);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, "0")}:${mStr} ${suffix}`;
}

function isPastSlotForDate(hhmm: string, dateStr: string, today: string, leadMinutes = 15): boolean {
  if (dateStr < today) return true;
  if (dateStr > today) return false;
  const [hStr, mStr] = hhmm.slice(0, 5).split(":");
  const slotMin = Number(hStr) * 60 + Number(mStr);
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  return slotMin < nowMin + leadMinutes;
}

export const BookPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { settings, vehicleTypes } = useSettings();
  const { user, isAuthenticated } = useAuth();

  const preselectedServiceId = searchParams.get("service")
    ? Number(searchParams.get("service"))
    : null;
  const preselectedOfferId = searchParams.get("offer") ? Number(searchParams.get("offer")) : null;
  const preselectedVehicleType = searchParams.get("vehicle_type") || "";
  const preselectedTile = searchParams.get("tile") || "";
  const preselectedDate = searchParams.get("date") || "";
  const preselectedTime = searchParams.get("time") || "";

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [vehicleTypeSlug, setVehicleTypeSlug] = useState(preselectedVehicleType || "car");
  const [savedVehicles, setSavedVehicles] = useState<Vehicle[]>([]);
  const [selectedSavedVehicleId, setSelectedSavedVehicleId] = useState<number | null>(null);
  const [showAddVehicle, setShowAddVehicle] = useState(false);
  const [saveVehicle, setSaveVehicle] = useState(false);

  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [fuelType, setFuelType] = useState("");
  const [sizeCategory, setSizeCategory] = useState("");

  const [activeTile, setActiveTile] = useState<CategoryTileId>(() => {
    if (preselectedTile === "car-service" || preselectedTile === "bike-service") {
      return preselectedTile;
    }
    if (preselectedTile === "car-wash" || preselectedTile === "car-washing") {
      return "car-wash";
    }
    if (preselectedTile === "bike-wash" || preselectedTile === "bike-washing") {
      return "bike-wash";
    }
    return preselectedVehicleType === "bike" || preselectedVehicleType === "scooter"
      ? "bike-service"
      : "car-service";
  });
  const [compatibleServices, setCompatibleServices] = useState<Service[]>([]);
  const [loadingServices, setLoadingServices] = useState(false);
  const [selectedServices, setSelectedServices] = useState<Record<number, number[]>>({});

  const todayStr = formatLocalDate(new Date());
  const [scheduledDate, setScheduledDate] = useState(
    () => preselectedDate || todayStr
  );
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const base = preselectedDate ? new Date(`${preselectedDate}T00:00:00`) : new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });
  const [availability, setAvailability] = useState<AvailabilityResponse | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedStartTime, setSelectedStartTime] = useState(preselectedTime);
  const [calendarSummary, setCalendarSummary] = useState<Record<string, string>>({});
  const [slotRefreshKey, setSlotRefreshKey] = useState(0);
  const [ineligibleOfferPopup, setIneligibleOfferPopup] = useState<{
    title: string;
    reason: string;
  } | null>(null);
  const [preselectedOfferTitle, setPreselectedOfferTitle] = useState<string>("");
  const [couponInput, setCouponInput] = useState<string>("");
  const [appliedCouponCode, setAppliedCouponCode] = useState<string>("");

  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [pickupDrop, setPickupDrop] = useState<"DROP_OFF" | "PICKUP_AND_DROP">("DROP_OFF");
  const [pickupAddress, setPickupAddress] = useState("");
  const [pickupPincode, setPickupPincode] = useState("");
  const [pickupLat, setPickupLat] = useState<string | null>(null);
  const [pickupLng, setPickupLng] = useState<string | null>(null);
  const [detectingGps, setDetectingGps] = useState(false);
  const [gpsNotice, setGpsNotice] = useState("");
  const [pincodeLookupErr, setPincodeLookupErr] = useState("");
  const [pushMsg, setPushMsg] = useState("");
  const [pushBusy, setPushBusy] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("PAY_AT_GARAGE");
  const [paymentReference, setPaymentReference] = useState("");
  const [upiQrData, setUpiQrData] = useState<{
    upi_id: string;
    payee_name: string;
    amount: string;
    upi_uri: string;
    qr_svg_data_url: string;
  } | null>(null);
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [selectedOfferId, setSelectedOfferId] = useState<number | null>(preselectedOfferId);
  const [creditsToRedeem, setCreditsToRedeem] = useState<string>("0");
  const [checkoutPreview, setCheckoutPreview] = useState<CheckoutPreviewResponse | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [confirmedBooking, setConfirmedBooking] = useState<Booking | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  const currency = settings?.currency_symbol || "₹";
  const taxRate = Number(settings?.tax_percentage || 0);

  useEffect(() => {
    if (user) {
      setGuestName((prev) => prev || `${user.first_name} ${user.last_name}`.trim() || user.username);
      setGuestPhone((prev) => prev || user.phone || "");
      setGuestEmail((prev) => prev || user.email || "");
      setPickupAddress((prev) => prev || user.customer_profile?.address || "");
    }
  }, [user]);

  useEffect(() => {
    if (!isAuthenticated) {
      setSavedVehicles([]);
      setShowAddVehicle(true);
      return;
    }
    apiRequest<Vehicle[]>("/customer/vehicles/")
      .then((list) => {
        setSavedVehicles(list);
        if (list.length > 0) {
          const matched = preselectedVehicleType
            ? list.find(
                (v) =>
                  v.vehicle_type_slug === preselectedVehicleType ||
                  (preselectedVehicleType === "bike" && v.vehicle_type_slug === "scooter")
              )
            : list[0];
          if (matched) {
            setSelectedSavedVehicleId(matched.id);
            setVehicleTypeSlug(matched.vehicle_type_slug);
            setBrand(matched.brand);
            setModel(matched.model);
            setRegistrationNumber(matched.registration_number);
            setFuelType(matched.fuel_type);
            setSizeCategory(matched.size_category);
            setShowAddVehicle(false);
          } else {
            setSelectedSavedVehicleId(null);
            setShowAddVehicle(true);
          }
        } else {
          setShowAddVehicle(true);
        }
      })
      .catch(() => setShowAddVehicle(true));
  }, [isAuthenticated, preselectedVehicleType]);

  useEffect(() => {
    if (settings?.enabled_payment_methods?.length) {
      setPaymentMethod(settings.enabled_payment_methods[0]);
    }
  }, [settings]);

  useEffect(() => {
    if (!vehicleTypeSlug) return;
    setLoadingServices(true);
    apiRequest<Service[]>(`/catalog/services/?vehicle_type=${encodeURIComponent(vehicleTypeSlug)}`, {
      skipAuth: true,
    })
      .then((list) => {
        setCompatibleServices(list);
        setSelectedServices((prev) => {
          const validIds = new Set(list.map((s) => s.id));
          const pruned: Record<number, number[]> = {};
          for (const [k, v] of Object.entries(prev)) {
            if (validIds.has(Number(k))) pruned[Number(k)] = v;
          }
          if (
            Object.keys(pruned).length === 0 &&
            preselectedServiceId &&
            validIds.has(preselectedServiceId)
          ) {
            pruned[preselectedServiceId] = [];
          }
          return pruned;
        });
      })
      .catch(() => setCompatibleServices([]))
      .finally(() => setLoadingServices(false));
  }, [vehicleTypeSlug, preselectedServiceId]);

  const displayedServices = useMemo(() => {
    const tile = CATEGORY_TILES.find((t) => t.id === activeTile);
    if (!tile) return compatibleServices;
    const filtered = compatibleServices.filter((svc) => {
      const cat = `${svc.category_name} ${svc.name}`.toLowerCase();
      const isWashSvc = cat.includes("wash") || cat.includes("foam") || cat.includes("detail") || cat.includes("ceramic");
      return tile.isWash ? isWashSvc : !isWashSvc;
    });
    return filtered.length > 0 ? filtered : compatibleServices;
  }, [compatibleServices, activeTile]);

  const selectedList = useMemo(() => {
    return compatibleServices
      .filter((s) => selectedServices[s.id] !== undefined)
      .map((svc) => {
        const addonIds = selectedServices[svc.id] || [];
        const chosenAddons = svc.addons.filter((a) => addonIds.includes(a.id));
        const addonPrice = chosenAddons.reduce((acc, a) => acc + Number(a.price), 0);
        const addonDur = chosenAddons.reduce((acc, a) => acc + a.duration_minutes, 0);
        return {
          service: svc,
          addons: chosenAddons,
          lineTotal: Number(svc.base_price) + addonPrice,
          lineDuration: svc.estimated_duration_minutes + addonDur,
        };
      });
  }, [compatibleServices, selectedServices]);

  const totalDuration = useMemo(
    () => selectedList.reduce((acc, item) => acc + item.lineDuration, 0),
    [selectedList]
  );
  const subtotal = useMemo(
    () => selectedList.reduce((acc, item) => acc + item.lineTotal, 0),
    [selectedList]
  );
  const taxAmount = checkoutPreview
    ? Number(checkoutPreview.tax_amount)
    : Number(((subtotal * taxRate) / 100).toFixed(2));
  const totalAmount = checkoutPreview
    ? Number(checkoutPreview.total_amount)
    : Number((subtotal + taxAmount).toFixed(2));
  const depositPercent = Math.max(5, Math.min(90, Number(settings?.deposit_percentage || 25)));
  const depositAmount = Number(((totalAmount * depositPercent) / 100).toFixed(2));
  const payNowAmount = paymentMethod === "DEPOSIT" ? depositAmount : totalAmount;

  useEffect(() => {
    if (step !== 4 || (paymentMethod !== "ONLINE" && paymentMethod !== "DEPOSIT") || payNowAmount <= 0) {
      setUpiQrData(null);
      return;
    }
    let active = true;
    apiRequest<{
      upi_id: string;
      payee_name: string;
      amount: string;
      upi_uri: string;
      qr_svg_data_url: string;
    }>(
      `/payments/upi-qr/?amount=${payNowAmount.toFixed(2)}&note=${encodeURIComponent(
        paymentMethod === "DEPOSIT" ? "Axion Deposit" : "Axion Service"
      )}`,
      { skipAuth: true }
    )
      .then((res) => {
        if (active) setUpiQrData(res);
      })
      .catch(() => {
        if (active) setUpiQrData(null);
      });
    return () => {
      active = false;
    };
  }, [step, paymentMethod, payNowAmount]);

  useEffect(() => {
    if (!preselectedOfferId) return;
    apiRequest<{
      available_offers?: Array<{ id: number; title: string }>;
      expired_offers?: Array<{ id: number; title: string }>;
    }>("/offers/", {
      skipAuth: true,
    })
      .then((res) => {
        const all = [...(res.available_offers || []), ...(res.expired_offers || [])];
        const found = all.find(
          (o) => Number(o.id) === Number(preselectedOfferId)
        );
        if (found?.title) setPreselectedOfferTitle(found.title);
      })
      .catch(() => {});
  }, [preselectedOfferId]);

  useEffect(() => {
    if (step !== 4 || selectedList.length === 0) return;
    let active = true;
    setLoadingPreview(true);
    apiRequest<CheckoutPreviewResponse>("/bookings/checkout-preview/", {
      method: "POST",
      body: JSON.stringify({
        vehicle_type_slug: vehicleTypeSlug,
        services: selectedList.map((item) => ({
          service_id: item.service.id,
          addon_ids: item.addons.map((a) => a.id),
        })),
        offer_id: selectedOfferId,
        coupon_code: appliedCouponCode || undefined,
        credits_to_redeem: creditsToRedeem || "0",
        pickup_drop_preference: pickupDrop,
        pickup_pincode: pickupPincode.trim(),
        pickup_lat: pickupLat,
        pickup_lng: pickupLng,
      }),
    })
      .then((res) => {
        if (!active) return;
        setCheckoutPreview(res);
        if (appliedCouponCode && res.applied_offer_id && !res.offer_ineligible_reason) {
          setSelectedOfferId(res.applied_offer_id);
        }
        if (res.offer_ineligible_reason && (selectedOfferId || appliedCouponCode)) {
          setSelectedOfferId(null);
          setAppliedCouponCode("");
          setIneligibleOfferPopup({
            title: res.rejected_offer_title || preselectedOfferTitle || "Selected Offer",
            reason: res.offer_ineligible_reason,
          });
        }
      })
      .catch((err) => {
        if (!active) return;
        if (selectedOfferId) {
          setSelectedOfferId(null);
          setIneligibleOfferPopup({
            title: preselectedOfferTitle || "Selected Offer",
            reason: err instanceof Error ? err.message : "Offer not eligible for these services.",
          });
        }
      })
      .finally(() => {
        if (active) setLoadingPreview(false);
      });
      return () => {
        active = false;
      };
    }, [step, selectedList, vehicleTypeSlug, selectedOfferId, appliedCouponCode, creditsToRedeem, pickupDrop, pickupPincode, pickupLat, pickupLng]);

  useEffect(() => {
    if (pickupDrop !== "PICKUP_AND_DROP") return;
    const pc = pickupPincode.replace(/\D/g, "");
    if (pc.length !== 6) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      apiRequest<{ lat: string | null; lng: string | null }>(
        `/geo/lookup-pincode/?pincode=${pc}`,
        { skipAuth: true, signal: controller.signal }
      )
        .then((res) => {
          if (controller.signal.aborted) return;
          if (res.lat && res.lng) {
            setPickupLat(res.lat);
            setPickupLng(res.lng);
            setPincodeLookupErr("");
          } else {
            setPickupLat(null);
            setPickupLng(null);
            setPincodeLookupErr(
              "Unable to verify pincode distance — please check pincode or use Detect GPS Location."
            );
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setPincodeLookupErr(
              "Unable to verify pincode distance — please check pincode or use Detect GPS Location."
            );
          }
        });
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [pickupDrop, pickupPincode]);

  useEffect(() => {
    if (step !== 3 || !scheduledDate || totalDuration <= 0) return;
    let active = true;
    const fetchLiveSlots = (silent = false) => {
      if (!silent) setLoadingSlots(true);
      apiRequest<AvailabilityResponse>(
        `/bookings/availability/?date=${scheduledDate}&duration=${totalDuration}&vehicle_type=${encodeURIComponent(
          vehicleTypeSlug
        )}`,
        { skipAuth: true }
      )
        .then((res) => {
          if (!active) return;
          setAvailability(res);
          const leadMins = Number(settings?.booking_lead_time_minutes ?? 15);
          const openSlots = res.slots.filter(
            (s) =>
              s.is_available !== false &&
              s.status !== "booked" &&
              !isPastSlotForDate(s.start_time, scheduledDate, todayStr, leadMins)
          );
          setSelectedStartTime((prev) => {
            const target = prev || preselectedTime;
            if (!target) {
              const firstOpen = openSlots[0];
              return firstOpen ? firstOpen.start_time : "";
            }
            const match = openSlots.find(
              (s) => s.start_time.slice(0, 5) === target.slice(0, 5)
            );
            return match ? match.start_time : openSlots[0]?.start_time || "";
          });
        })
        .catch(() => {
          if (active && !silent) setAvailability(null);
        })
        .finally(() => {
          if (active && !silent) setLoadingSlots(false);
        });
    };

    fetchLiveSlots(false);
    const timer = window.setInterval(() => fetchLiveSlots(true), 25000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [step, scheduledDate, totalDuration, vehicleTypeSlug, preselectedTime, todayStr, settings?.booking_lead_time_minutes, slotRefreshKey]);

  useEffect(() => {
    if (step !== 3 || totalDuration <= 0) return;
    const monthKey = `${calendarMonth.getFullYear()}-${String(
      calendarMonth.getMonth() + 1
    ).padStart(2, "0")}`;
    let active = true;
    apiRequest<{ days?: Record<string, string> }>(
      `/bookings/calendar-summary/?month=${monthKey}&duration=${totalDuration}&vehicle_type=${encodeURIComponent(
        vehicleTypeSlug
      )}`,
      { skipAuth: true }
    )
      .then((res) => {
        if (active && res?.days) setCalendarSummary(res.days);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [step, calendarMonth, totalDuration, vehicleTypeSlug, slotRefreshKey]);

  const applySavedVehicle = (v: Vehicle) => {
    setSelectedSavedVehicleId(v.id);
    setShowAddVehicle(false);
    setVehicleTypeSlug(v.vehicle_type_slug);
    setBrand(v.brand);
    setModel(v.model);
    setRegistrationNumber(v.registration_number);
    setFuelType(v.fuel_type);
    setSizeCategory(v.size_category);
    setActiveTile(
      v.vehicle_type_slug.includes("bike") || v.vehicle_type_slug.includes("scooter")
        ? "bike-service"
        : "car-service"
    );
  };

  const isTwoWheeler = vehicleTypeSlug === "bike" || vehicleTypeSlug === "scooter";

  const handleTileSelect = (tile: (typeof CATEGORY_TILES)[number]) => {
    const tileIsTwoWheeler = tile.vehicleSlug === "bike";
    if (tileIsTwoWheeler !== isTwoWheeler) return;
    setActiveTile(tile.id);
  };

  const toggleService = (svcId: number) => {
    setSelectedServices((prev) => {
      const next = { ...prev };
      if (next[svcId] !== undefined) delete next[svcId];
      else next[svcId] = [];
      return next;
    });
  };

  const toggleAddon = (svcId: number, addonId: number) => {
    setSelectedServices((prev) => {
      const current = prev[svcId] || [];
      const exists = current.includes(addonId);
      return {
        ...prev,
        [svcId]: exists ? current.filter((id) => id !== addonId) : [...current, addonId],
      };
    });
  };

  const validateAndNext = () => {
    setError("");
    if (step === 1) {
      if (!brand.trim() || !model.trim()) {
        setError("Please select a saved vehicle or enter your vehicle brand and model.");
        return;
      }
      if (isTwoWheeler && !activeTile.startsWith("bike")) {
        setActiveTile("bike-service");
        setSelectedServices({});
      } else if (!isTwoWheeler && !activeTile.startsWith("car")) {
        setActiveTile("car-service");
        setSelectedServices({});
      }
    }
    if (step === 2 && selectedList.length === 0) {
      setError("Please select at least one service package to continue.");
      return;
    }
    if (step === 3 && !selectedStartTime) {
      setError("Please select an available time slot.");
      return;
    }
    setStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : s));
  };

  const submitBooking = async () => {
    const cleanPhone = guestPhone.replace(/\D/g, "");
    const cleanEmail = guestEmail.trim();
    if (!guestName.trim() || cleanPhone.length < 10) {
      setError("Please enter your full name and a valid 10-digit mobile number.");
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (scheduledDate < todayStr) {
      setError("Please select today or an upcoming date.");
      setStep(3);
      return;
    }
    if (pickupDrop === "PICKUP_AND_DROP" && !pickupAddress.trim()) {
      setError("Please enter your pickup address & landmark for Pickup & Drop.");
      return;
    }
    if (
      pickupDrop === "PICKUP_AND_DROP" &&
      pickupPincode.replace(/\D/g, "").length !== 6 &&
      (!pickupLat || !pickupLng)
    ) {
      setError("Please enter a valid 6-digit pickup pincode or use Detect GPS Location.");
      return;
    }
    if (pickupDrop === "PICKUP_AND_DROP" && checkoutPreview?.pickup_blocked_reason) {
      setError(checkoutPreview.pickup_blocked_reason);
      return;
    }
    const cleanUtr = paymentReference.trim().toUpperCase();
    if (paymentMethod === "ONLINE" || paymentMethod === "DEPOSIT") {
      if (settings?.require_payment_before_booking && !cleanUtr) {
        setError("Please enter your UPI / UTR reference number after completing payment.");
        return;
      }
      if (cleanUtr && !/^[A-Z0-9]{8,24}$/.test(cleanUtr)) {
        setError("Please enter a valid 8–24 character alphanumeric UPI / UTR reference number.");
        return;
      }
    }
    setSubmitting(true);
    setError("");
    try {
      const payload = {
        vehicle_type_slug: vehicleTypeSlug,
        vehicle_id: selectedSavedVehicleId,
        save_vehicle: isAuthenticated && !selectedSavedVehicleId ? saveVehicle : false,
        brand: brand.trim(),
        model: model.trim(),
        registration_number: registrationNumber.trim(),
        fuel_type: fuelType.trim(),
        size_category: sizeCategory.trim(),
        services: selectedList.map((item) => ({
          service_id: item.service.id,
          addon_ids: item.addons.map((a) => a.id),
        })),
        scheduled_date: scheduledDate,
        start_time: selectedStartTime,
        guest_name: guestName.trim(),
        guest_phone: guestPhone.trim(),
        guest_email: guestEmail.trim(),
        pickup_drop_preference: pickupDrop,
        pickup_address: pickupDrop === "PICKUP_AND_DROP" ? pickupAddress.trim() : "",
        pickup_pincode: pickupDrop === "PICKUP_AND_DROP" ? pickupPincode.trim() : "",
        pickup_lat: pickupDrop === "PICKUP_AND_DROP" ? pickupLat : null,
        pickup_lng: pickupDrop === "PICKUP_AND_DROP" ? pickupLng : null,
        problem_description: "",
        customer_notes: "",
        payment_method: paymentMethod,
        payment_reference:
          paymentMethod === "ONLINE" || paymentMethod === "DEPOSIT"
            ? paymentReference.trim()
            : "",
        offer_id: checkoutPreview?.applied_offer_id || null,
        credits_to_redeem: checkoutPreview?.credits_redeemed || "0.00",
      };
      const created = await apiRequest<Booking>("/bookings/", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (
        settings?.online_gateway_configured &&
        (paymentMethod === "ONLINE" || paymentMethod === "DEPOSIT")
      ) {
        try {
          const order = await apiRequest<{
            order_id: string;
            amount_paise: number;
            currency: string;
            key_id: string;
            booking_reference: string;
          }>("/payments/razorpay/create-order/", {
            method: "POST",
            body: JSON.stringify({ booking_reference: created.booking_reference }),
          });
          await new Promise<void>((resolve) => {
            const s = document.createElement("script");
            s.src = "https://checkout.razorpay.com/v1/checkout.js";
            s.onload = () => resolve();
            s.onerror = () => resolve();
            document.body.appendChild(s);
          });
          const RazorpayCtor = (window as unknown as { Razorpay?: new (opts: Record<string, unknown>) => { open: () => void } }).Razorpay;
          if (RazorpayCtor) {
            await new Promise<void>((resolve, reject) => {
              const rzp = new RazorpayCtor({
                key: order.key_id,
                amount: order.amount_paise,
                currency: order.currency,
                name: settings.garage_name || "Axion Autoworks",
                description: `Booking ${created.booking_reference}`,
                order_id: order.order_id,
                prefill: {
                  name: guestName.trim(),
                  email: cleanEmail || undefined,
                  contact: guestPhone.trim(),
                },
                handler: async (resp: Record<string, string>) => {
                  try {
                    const verified = await apiRequest<{ booking: Booking }>("/payments/razorpay/verify/", {
                      method: "POST",
                      body: JSON.stringify({
                        booking_reference: created.booking_reference,
                        razorpay_order_id: resp.razorpay_order_id,
                        razorpay_payment_id: resp.razorpay_payment_id,
                        razorpay_signature: resp.razorpay_signature,
                      }),
                    });
                    setConfirmedBooking(verified.booking || created);
                    resolve();
                  } catch (e) {
                    reject(e);
                  }
                },
                modal: {
                  ondismiss: () => resolve(),
                },
              });
              rzp.open();
            });
            setStep(5);
            return;
          }
        } catch {
          // Fall back to booking confirmation with Pay-at-Garage status if gateway modal dismissed/unavailable
        }
      }

      setConfirmedBooking(created);
      setStep(5);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setSelectedStartTime("");
        setSlotRefreshKey((k) => k + 1);
        setError(
          "Your selected slot was just booked by another customer. Please pick another green slot."
        );
        setStep(3);
      } else {
        setError(err instanceof Error ? err.message : "Could not complete booking.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Calendar Grid Helpers
  const year = calendarMonth.getFullYear();
  const monthIdx = calendarMonth.getMonth();
  const firstDayOfWeek = new Date(year, monthIdx, 1).getDay();
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();

  // ==================== BOOKING CONFIRMED SCREEN ====================
  if (step === 5 && confirmedBooking) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-[#090A0D] px-4 py-10 text-white">
        <div className="mx-auto flex max-w-md flex-col items-center text-center">
          <motion.div
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.35, ease: PREMIUM_EASE }}
            className="flex h-20 w-20 items-center justify-center rounded-full border-4 border-emerald-400/30 bg-emerald-500 text-white shadow-[0_0_40px_rgba(16,185,129,0.55)]"
          >
            <Check className="h-10 w-10 stroke-[3]" />
          </motion.div>

          <h1 className="mt-6 font-display text-2xl font-bold text-white sm:text-3xl">
            Booking Confirmed!
          </h1>
          <p className="mt-2 text-sm text-[#94A3B8]">
            Your service has been booked successfully.
          </p>

          <div className="mt-7 w-full rounded-2xl border border-white/10 bg-[#141720] p-5">
            <p className="text-xs font-medium text-[#94A3B8]">Booking Reference</p>
            <div className="mt-2 flex items-center justify-center gap-3">
              <span className="font-mono-num text-xl font-bold tracking-wide text-white">
                #{confirmedBooking.booking_reference}
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(confirmedBooking.booking_reference);
                  setCopiedRef(true);
                  window.setTimeout(() => setCopiedRef(false), 1800);
                }}
                aria-label="Copy booking reference"
                className="rounded-lg border border-white/15 bg-white/5 p-1.5 text-[#CBD5E1] hover:border-slate-400 hover:text-white"
              >
                {copiedRef ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
            <p className="mt-2 text-xs text-[#94A3B8]">
              {confirmedBooking.scheduled_date} &bull; {formatSlot12h(confirmedBooking.start_time)} &bull;{" "}
              {currency}
              {Number(confirmedBooking.total_amount).toLocaleString()}
            </p>
            {confirmedBooking.pickup_pin && (
              <div className="mt-3 inline-flex items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200">
                <span>Handover PIN:</span>
                <span className="font-mono-num text-sm tracking-widest">{confirmedBooking.pickup_pin}</span>
              </div>
            )}
          </div>

          <div className="mt-6 w-full space-y-3">
            {isPushSupported() ? (
              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={async () => {
                    setPushBusy(true);
                    try {
                      const res = await enableMobilePushAlerts({
                        bookingReference: confirmedBooking.booking_reference,
                        phone: confirmedBooking.guest_phone || guestPhone,
                      });
                      setPushMsg(res.message);
                    } finally {
                      setPushBusy(false);
                    }
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/15 py-3 text-xs font-bold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                >
                  <Bell className="h-4 w-4 text-sky-300" />
                  {pushBusy ? "Enabling Alerts..." : "Enable Mobile Lock-Screen Alerts (Vibrate + Tone)"}
                </button>
                {pushMsg && <p className="text-[11px] font-medium text-emerald-300">{pushMsg}</p>}
              </div>
            ) : isIosBrowserWithoutPush() ? (
              <p className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-[11px] text-sky-200">
                iPhone user? Tap <strong>Share &rarr; Add to Home Screen</strong> in Safari to get mobile lock-screen alerts.
              </p>
            ) : null}
            <Link
              to={`/track?ref=${confirmedBooking.booking_reference}`}
              className="btn-primary flex w-full items-center justify-center gap-2 py-3.5 text-sm font-bold"
            >
              <span>View Booking</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/"
              className="btn-dark flex w-full items-center justify-center py-3 text-sm font-semibold"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#090A0D] text-[#F8FAFC]">
      <div className="mx-auto max-w-lg px-4 pt-4 pb-10 sm:px-6 lg:max-w-2xl lg:py-8">
        {/* Compact App Top Bar */}
        <div className="flex items-center justify-between pb-4">
          <button
            type="button"
            onClick={() => (step > 1 ? setStep((s) => (s - 1) as 1 | 2 | 3 | 4) : navigate(-1))}
            aria-label="Back"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-[#141720] text-white hover:border-slate-400"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <h1 className="font-display text-base font-bold text-white sm:text-lg">Quick Book</h1>
          <Link
            to={step === 1 ? "/" : "/services"}
            aria-label={step === 1 ? "Close" : "Search services"}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-[#141720] text-[#CBD5E1] hover:border-slate-400 hover:text-white"
          >
            {step === 1 ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
          </Link>
        </div>

        {/* 4-Step Numbered Stepper */}
        <div className="mb-6 grid grid-cols-4 items-center gap-1">
          {QUICK_STEPS.map((st, idx) => {
            const done = step > st.num;
            const active = step === st.num;
            return (
              <div key={st.num} className="flex flex-col items-center text-center">
                <div className="relative flex w-full items-center justify-center">
                  {idx > 0 && (
                    <span
                      className={`absolute right-1/2 left-0 h-[2px] -translate-y-1/2 ${
                        step >= st.num ? "bg-[#0F172A]" : "bg-white/15"
                      }`}
                    />
                  )}
                  {idx < QUICK_STEPS.length - 1 && (
                    <span
                      className={`absolute left-1/2 right-0 h-[2px] -translate-y-1/2 ${
                        done ? "bg-[#0F172A]" : "bg-white/15"
                      }`}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (done) setStep(st.num as 1 | 2 | 3 | 4);
                    }}
                    className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold transition ${
                      done || active
                        ? "bg-[#EF233C] text-white shadow-[0_0_12px_rgba(239,35,60,0.6)]"
                        : "border border-white/20 bg-[#141720] text-[#94A3B8]"
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5 stroke-[3]" /> : st.num}
                  </button>
                </div>
                <span
                  className={`mt-1.5 text-[10px] font-semibold ${
                    active ? "text-white" : done ? "text-[#CBD5E1]" : "text-[#64748B]"
                  }`}
                >
                  {st.label}
                </span>
              </div>
            );
          })}
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        <AnimatePresence mode="wait">
          {/* ==================== STEP 1: SELECT VEHICLE ==================== */}
          {step === 1 && (
            <motion.div
              key="step1"
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.2, ease: PREMIUM_EASE }}
              className="space-y-3"
            >
              <h2 className="font-display text-lg font-bold text-white">Select Vehicle</h2>

              {savedVehicles.map((v) => {
                const selected = selectedSavedVehicleId === v.id && !showAddVehicle;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => applySavedVehicle(v)}
                    className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left transition ${
                      selected
                        ? "border-2 border-[#EF233C] bg-white text-[#111318] shadow-[0_12px_28px_-14px_rgba(239,35,60,0.55)]"
                        : "border-white/15 bg-white text-[#111318] opacity-95 hover:opacity-100"
                    }`}
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="relative h-12 w-16 shrink-0 overflow-hidden rounded-xl bg-[#F1F5F9]">
                        <img
                          src={
                            v.vehicle_type_slug.includes("bike") || v.vehicle_type_slug.includes("scooter")
                              ? "/images/service-bike.jpg"
                              : "/images/hero-mechanic-bay.jpg"
                          }
                          alt={`${v.brand} ${v.model}`}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div>
                        <p className="font-display text-sm font-bold text-[#111318]">
                          {v.brand} {v.model}
                        </p>
                        <p className="font-mono-num text-xs font-medium text-[#64748B]">
                          {v.registration_number || v.vehicle_type_name}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                        selected
                          ? "border-[#EF233C] bg-[#EF233C] text-white"
                          : "border-slate-300 bg-transparent text-transparent"
                      }`}
                    >
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setSelectedSavedVehicleId(null);
                  setShowAddVehicle((v) => !v);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-white/20 bg-[#141720] py-4 text-sm font-semibold text-white transition hover:border-slate-400"
              >
                <Plus className="h-4 w-4 text-[#EF233C]" />
                <span>Add New Vehicle</span>
              </button>

              {showAddVehicle && (
                <div className="space-y-3 rounded-2xl border border-white/10 bg-[#141720] p-4">
                  <div>
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                      Vehicle Type
                    </label>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {vehicleTypes.map((vt) => {
                        const active = vehicleTypeSlug === vt.slug;
                        return (
                          <button
                            key={vt.id}
                            type="button"
                            onClick={() => {
                              setSelectedSavedVehicleId(null);
                              setVehicleTypeSlug(vt.slug);
                              setSelectedServices({});
                              setActiveTile(
                                vt.slug.includes("bike") || vt.slug.includes("scooter")
                                  ? "bike-service"
                                  : "car-service"
                              );
                            }}
                            className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                              active
                                ? "border-[#EF233C] bg-[#EF233C]/15 text-white"
                                : "border-white/10 bg-[#0D0F14] text-[#94A3B8] hover:text-white"
                            }`}
                          >
                            <VehicleIcon type={vt.slug} className="h-4 w-4" />
                            <span>{vt.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      placeholder="Brand (e.g. Honda, Yamaha)"
                      value={brand}
                      onChange={(e) => setBrand(e.target.value)}
                      className="input-editorial px-3 py-2.5 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Model (e.g. City, R15)"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      className="input-editorial px-3 py-2.5 text-sm"
                    />
                  </div>

                  <input
                    type="text"
                    placeholder="Plate Number (e.g. MH12AB1234)"
                    value={registrationNumber}
                    onChange={(e) => setRegistrationNumber(e.target.value.toUpperCase())}
                    className="input-editorial px-3 py-2.5 font-mono-num text-sm uppercase"
                  />

                  {isAuthenticated && (
                    <label className="flex items-center gap-2 text-xs text-[#CBD5E1]">
                      <input
                        type="checkbox"
                        checked={saveVehicle}
                        onChange={(e) => setSaveVehicle(e.target.checked)}
                        className="accent-[#0F172A]"
                      />
                      Save this vehicle to my profile
                    </label>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={validateAndNext}
                className="btn-primary mt-4 flex w-full items-center justify-center gap-2 py-3.5 text-sm font-bold"
              >
                <span>Next</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </motion.div>
          )}

          {/* ==================== STEP 2: SELECT SERVICE ==================== */}
          {step === 2 && (
            <motion.div
              key="step2"
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.2, ease: PREMIUM_EASE }}
              className="space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-white">Select Service</h2>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="rounded-lg border border-white/15 bg-[#141720] px-2.5 py-1 text-[11px] font-semibold text-[#CBD5E1] hover:border-slate-400 hover:text-white"
                >
                  {brand} {model} ({vehicleTypeSlug.toUpperCase()}) &bull; Change
                </button>
              </div>

              {preselectedOfferId && preselectedOfferTitle && (
                <div className="flex items-center gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                  <Gift className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>
                    Applying Offer: <strong className="text-white">{preselectedOfferTitle}</strong> — choose a qualifying package to claim discount.
                  </span>
                </div>
              )}

              {/* 2x2 Image Category Tiles (Locked to Step 1 Vehicle Type) */}
              <div className="grid grid-cols-2 gap-3">
                {CATEGORY_TILES.map((tile) => {
                  const tileAllowed = (tile.vehicleSlug === "bike") === isTwoWheeler;
                  const selected = tileAllowed && activeTile === tile.id;
                  return (
                    <button
                      key={tile.id}
                      type="button"
                      disabled={!tileAllowed}
                      onClick={() => handleTileSelect(tile)}
                      title={
                        tileAllowed
                          ? tile.title
                          : `${tile.title} is only available for ${tile.vehicleSlug === "bike" ? "Bike / Scooter" : "Car / SUV"}`
                      }
                      className={`group relative overflow-hidden rounded-2xl border text-left transition ${
                        !tileAllowed
                          ? "cursor-not-allowed border-white/5 opacity-35 grayscale"
                          : selected
                          ? "border-2 border-[#EF233C] shadow-[0_12px_28px_-12px_rgba(239,35,60,0.65)]"
                          : "border-white/10 hover:border-white/25"
                      }`}
                    >
                      <div className="axion-dark-surface relative aspect-[4/3] w-full bg-[#141720]">
                        <img
                          src={tile.image}
                          alt={tile.title}
                          className={`h-full w-full object-cover transition duration-300 ${
                            tileAllowed ? "group-hover:scale-105" : ""
                          }`}
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent" />
                        {!tileAllowed && (
                          <span className="absolute top-2.5 left-2.5 rounded bg-black/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-neutral-300 border border-white/15">
                            {tile.vehicleSlug === "bike" ? "Bike Only" : "Car / SUV Only"}
                          </span>
                        )}
                        {selected && (
                          <span className="absolute top-2.5 right-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#EF233C] text-white shadow">
                            <Check className="h-3.5 w-3.5 stroke-[3]" />
                          </span>
                        )}
                        <p className="absolute inset-x-3 bottom-2.5 text-center font-display text-sm font-bold text-white">
                          {tile.title}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Matching Live Packages */}
              <div className="space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Choose Package ({displayedServices.length})
                </p>
                {loadingServices ? (
                  <p className="text-xs text-[#94A3B8]">Loading packages...</p>
                ) : (
                  displayedServices.map((svc) => {
                    const isSelected = selectedServices[svc.id] !== undefined;
                    return (
                      <div
                        key={svc.id}
                        className={`rounded-xl border p-3.5 transition ${
                          isSelected
                            ? "border-[#EF233C] bg-[#EF233C]/10"
                            : "border-white/10 bg-[#141720]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleService(svc.id)}
                          className="flex w-full items-center justify-between gap-3 text-left"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-display text-sm font-bold text-white">{svc.name}</p>
                              <span className="rounded border border-white/10 bg-black/40 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider text-[#CBD5E1]">
                                {isTwoWheeler ? "2-Wheeler" : "4-Wheeler"}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-[#94A3B8]">
                              {svc.estimated_duration_minutes} mins &bull; {svc.category_name}
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="font-mono-num text-sm font-bold text-white">
                              {currency}
                              {Number(svc.base_price).toLocaleString()}
                            </span>
                            <span
                              className={`flex h-5 w-5 items-center justify-center rounded-full border ${
                                isSelected
                                  ? "border-[#EF233C] bg-[#EF233C] text-white"
                                  : "border-white/25 text-transparent"
                              }`}
                            >
                              <Check className="h-3 w-3 stroke-[3]" />
                            </span>
                          </div>
                        </button>

                        {isSelected && svc.addons.length > 0 && (
                          <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-white/10 pt-2.5">
                            {svc.addons.map((addon) => {
                              const picked = (selectedServices[svc.id] || []).includes(addon.id);
                              return (
                                <button
                                  key={addon.id}
                                  type="button"
                                  onClick={() => toggleAddon(svc.id, addon.id)}
                                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                                    picked
                                      ? "border-[#EF233C] bg-[#EF233C] text-white"
                                      : "border-white/15 bg-[#0D0F14] text-[#CBD5E1]"
                                  }`}
                                >
                                  + {addon.name} ({currency}
                                  {Number(addon.price).toLocaleString()})
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              <button
                type="button"
                onClick={validateAndNext}
                className="btn-primary flex w-full items-center justify-center gap-2 py-3.5 text-sm font-bold"
              >
                <span>Next</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </motion.div>
          )}

          {/* ==================== STEP 3: DATE & TIME ==================== */}
          {step === 3 && (
            <motion.div
              key="step3"
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.2, ease: PREMIUM_EASE }}
              className="space-y-4"
            >
              <h2 className="font-display text-lg font-bold text-white">Choose Date</h2>

              {/* White Interactive Calendar Card */}
              <div className="rounded-2xl bg-white p-4 text-[#111318] shadow-lg">
                <div className="flex items-center justify-between pb-3">
                  <button
                    type="button"
                    onClick={() => setCalendarMonth(new Date(year, monthIdx - 1, 1))}
                    className="rounded-lg p-1.5 text-[#111318] hover:bg-slate-100"
                    aria-label="Previous month"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <p className="font-display text-sm font-bold">
                    {calendarMonth.toLocaleString("en-US", { month: "long", year: "numeric" })}
                  </p>
                  <button
                    type="button"
                    onClick={() => setCalendarMonth(new Date(year, monthIdx + 1, 1))}
                    className="rounded-lg p-1.5 text-[#111318] hover:bg-slate-100"
                    aria-label="Next month"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-[#64748B]">
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                    <span key={d} className="py-1">
                      {d}
                    </span>
                  ))}
                </div>

                <div className="mt-1 grid grid-cols-7 gap-1 text-center font-mono-num text-xs">
                  {Array.from({ length: firstDayOfWeek }).map((_, idx) => (
                    <span key={`empty-${idx}`} />
                  ))}
                  {Array.from({ length: daysInMonth }).map((_, idx) => {
                    const dayNum = idx + 1;
                    const dateStr = `${year}-${String(monthIdx + 1).padStart(2, "0")}-${String(
                      dayNum
                    ).padStart(2, "0")}`;
                    const isPast = dateStr < todayStr;
                    const dayStatus = calendarSummary[dateStr];
                    const isClosedOrHoliday = dayStatus === "closed" || dayStatus === "holiday";
                    const isFull = dayStatus === "full";
                    const isDisabled = isPast || isClosedOrHoliday;
                    const isSelected = dateStr === scheduledDate;
                    return (
                      <button
                        key={dateStr}
                        type="button"
                        disabled={isDisabled}
                        title={
                          dayStatus === "holiday"
                            ? "Garage Holiday"
                            : dayStatus === "closed"
                            ? "Weekly Off / Closed"
                            : isFull
                            ? "All slots booked"
                            : undefined
                        }
                        onClick={() => {
                          setScheduledDate(dateStr);
                          setSelectedStartTime("");
                        }}
                        className={`relative mx-auto flex h-9 w-9 flex-col items-center justify-center rounded-full font-semibold transition ${
                          isSelected
                            ? "bg-[#EF233C] text-white shadow-[0_4px_12px_rgba(239,35,60,0.5)]"
                            : isDisabled
                            ? "cursor-not-allowed text-slate-300"
                            : isFull
                            ? "text-rose-500 hover:bg-rose-50"
                            : "text-[#111318] hover:bg-slate-100"
                        }`}
                      >
                        <span>{dayNum}</span>
                        {!isSelected && dayStatus === "holiday" && (
                          <span className="absolute bottom-1 h-1 w-1 rounded-full bg-amber-400" />
                        )}
                        {!isSelected && isFull && (
                          <span className="absolute bottom-1 h-1 w-1 rounded-full bg-[#EF233C]" />
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2.5 flex items-center justify-center gap-4 border-t border-slate-100 pt-2 text-[10px] font-medium text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" /> Holiday
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#EF233C]" /> Full / Selected
                  </span>
                </div>
              </div>

              {/* Service Location & Available Slots */}
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#141720] px-3.5 py-2.5 text-xs">
                <span className="text-[#94A3B8]">Studio Location</span>
                <span className="truncate font-semibold text-white">
                  {settings?.address || "Axion Autoworks Studio, Indiranagar"}
                </span>
              </div>

              <div>
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-white">Available Slots</h3>
                  <div className="flex items-center gap-3 text-[11px] font-medium text-[#CBD5E1]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]" />
                      Available
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#EF233C]" />
                      Booked
                    </span>
                  </div>
                </div>
                {loadingSlots ? (
                  <p className="text-xs text-[#94A3B8]">Checking live bay availability...</p>
                ) : (() => {
                  const leadMins = Number(settings?.booking_lead_time_minutes ?? 15);
                  const visibleSlots = (availability?.slots || []).filter(
                    (slot) => !isPastSlotForDate(slot.start_time, scheduledDate, todayStr, leadMins)
                  );
                  if (!availability || visibleSlots.length === 0) {
                    const tomorrowDate = new Date();
                    tomorrowDate.setDate(tomorrowDate.getDate() + 1);
                    const tomorrowStr = formatLocalDate(tomorrowDate);
                    return (
                      <div className="space-y-3 rounded-xl border border-white/10 bg-[#141720] p-4 text-xs text-[#94A3B8]">
                        <p>
                          {scheduledDate === todayStr
                            ? "Today's service slots are closed. Please select tomorrow or another date."
                            : `No open slots on ${scheduledDate}. Please pick another date.`}
                        </p>
                        {scheduledDate === todayStr && (
                          <button
                            type="button"
                            onClick={() => {
                              setScheduledDate(tomorrowStr);
                              setSelectedStartTime("");
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25"
                          >
                            <span>Check Tomorrow&apos;s Slots</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  }
                  return (
                    <div className="grid grid-cols-3 gap-2">
                      {visibleSlots.map((slot) => {
                        const isBooked = slot.is_available === false || slot.status === "booked";
                        const picked = !isBooked && selectedStartTime === slot.start_time;
                        return (
                          <button
                            key={slot.start_time}
                            type="button"
                            disabled={isBooked}
                            onClick={() => {
                              if (!isBooked) setSelectedStartTime(slot.start_time);
                            }}
                            className={`flex flex-col items-center justify-center rounded-xl border py-2.5 px-1 font-mono-num text-xs font-bold transition ${
                              isBooked
                                ? "cursor-not-allowed border-[#EF233C]/40 bg-[#EF233C]/12 text-red-300/75"
                                : picked
                                ? "border-emerald-400 bg-emerald-500 text-white shadow-[0_6px_18px_-4px_rgba(16,185,129,0.7)]"
                                : "border-emerald-500/45 bg-emerald-500/12 text-emerald-300 hover:border-emerald-400 hover:bg-emerald-500/20"
                            }`}
                          >
                            <span className={isBooked ? "line-through opacity-80" : ""}>
                              {formatSlot12h(slot.start_time)}
                            </span>
                            <span
                              className={`mt-0.5 text-[9.5px] font-sans font-semibold uppercase tracking-wider ${
                                isBooked
                                  ? "text-[#EF233C]"
                                  : picked
                                  ? "text-white"
                                  : slot.remaining_bays === 1
                                  ? "text-amber-300"
                                  : "text-emerald-400/90"
                              }`}
                            >
                              {isBooked
                                ? "Booked"
                                : picked
                                ? "✓ Selected"
                                : slot.remaining_bays === 1
                                ? "1 Bay Left"
                                : "Available"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              <button
                type="button"
                onClick={validateAndNext}
                className="btn-primary flex w-full items-center justify-center gap-2 py-3.5 text-sm font-bold"
              >
                <span>Next</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </motion.div>
          )}

          {/* ==================== STEP 4: REVIEW & CONFIRM ==================== */}
          {step === 4 && (
            <motion.div
              key="step4"
              initial={{ opacity: 0, x: 12 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -12 }}
              transition={{ duration: 0.2, ease: PREMIUM_EASE }}
              className="space-y-4"
            >
              <h2 className="font-display text-lg font-bold text-white">Booking Summary</h2>

              {/* White High-Contrast Booking Summary Card */}
              <div className="rounded-2xl bg-white p-4 text-[#111318] shadow-lg sm:p-5">
                <div className="flex items-center gap-3.5 border-b border-slate-200 pb-4">
                  <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded-xl bg-[#F1F5F9]">
                    <VehicleIcon type={vehicleTypeSlug} className="h-8 w-8 text-[#111318]" />
                  </div>
                  <div>
                    <p className="font-display text-base font-bold text-[#111318]">
                      {brand} {model}
                    </p>
                    <p className="font-mono-num text-xs text-[#64748B]">
                      {registrationNumber || vehicleTypeSlug.toUpperCase()} &bull; {scheduledDate} &bull;{" "}
                      {formatSlot12h(selectedStartTime)}
                    </p>
                  </div>
                </div>

                <div className="mt-4 space-y-2.5 text-sm">
                  {selectedList.map((item) => (
                    <div key={item.service.id} className="flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-[#111318]">{item.service.name}</p>
                        {item.addons.length > 0 && (
                          <p className="text-[11px] text-[#64748B]">
                            + {item.addons.map((a) => a.name).join(", ")}
                          </p>
                        )}
                      </div>
                      <span className="font-mono-num font-bold text-[#111318]">
                        {currency}
                        {item.lineTotal.toLocaleString()}
                      </span>
                    </div>
                  ))}

                  {checkoutPreview && Number(checkoutPreview.offer_discount_amount) > 0 && (
                    <div className="flex items-center justify-between text-emerald-600">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Gift className="h-4 w-4" />
                        Offer ({checkoutPreview.applied_offer_title || "Applied"})
                      </span>
                      <span className="font-mono-num font-bold">
                        -{currency}
                        {Number(checkoutPreview.offer_discount_amount).toLocaleString()}
                      </span>
                    </div>
                  )}

                  {checkoutPreview && Number(checkoutPreview.credits_discount_amount) > 0 && (
                    <div className="flex items-center justify-between text-amber-600">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <Coins className="h-4 w-4" />
                        Credits Used
                      </span>
                      <span className="font-mono-num font-bold">
                        -{currency}
                        {Number(checkoutPreview.credits_discount_amount).toLocaleString()}
                      </span>
                    </div>
                  )}

                  {pickupDrop === "PICKUP_AND_DROP" && (
                    <div className="flex items-center justify-between text-xs text-[#64748B]">
                      <span>Pickup &amp; Drop Service</span>
                      <span className="font-mono-num font-semibold text-[#111318]">
                        {Number(checkoutPreview?.pickup_fee || 0) > 0
                          ? `${currency}${Number(checkoutPreview?.pickup_fee).toLocaleString()}`
                          : "FREE"}
                      </span>
                    </div>
                  )}

                  {taxAmount > 0 && (
                    <div className="flex items-center justify-between text-xs text-[#64748B]">
                      <span>Taxes ({taxRate}%)</span>
                      <span className="font-mono-num">
                        {currency}
                        {taxAmount.toLocaleString()}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between border-t border-slate-200 pt-3">
                    <span className="font-display text-base font-bold text-[#111318]">
                      Total Payable
                    </span>
                    <span className="font-mono-num text-2xl font-extrabold text-[#EF233C]">
                      {loadingPreview ? "..." : `${currency}${totalAmount.toLocaleString()}`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Offers & Credits Redemption */}
              {checkoutPreview && (
                <div className="space-y-3 rounded-2xl border border-white/10 bg-[#141720] p-4">
                  {(checkoutPreview.eligible_offers.length > 0 ||
                    (checkoutPreview.ineligible_offers?.length || 0) > 0) && (
                    <div>
                      <label className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                        Apply Eligible Offer
                      </label>
                      <select
                        value={selectedOfferId || ""}
                        onChange={(e) => {
                          const val = e.target.value ? Number(e.target.value) : null;
                          setAppliedCouponCode("");
                          if (!val) {
                            setSelectedOfferId(null);
                            return;
                          }
                          const inelig = (checkoutPreview.ineligible_offers || []).find(
                            (o) => Number(o.id) === val
                          );
                          if (inelig) {
                            setSelectedOfferId(null);
                            setIneligibleOfferPopup({
                              title: inelig.title,
                              reason:
                                inelig.ineligible_reason ||
                                "This offer is not applicable on your selected service.",
                            });
                            return;
                          }
                          setSelectedOfferId(val);
                        }}
                        className="input-editorial mt-1.5 px-3 py-2 text-xs"
                      >
                        <option value="">No offer selected</option>
                        {checkoutPreview.eligible_offers.map((o) => (
                          <option key={o.id} value={o.id}>
                            ✓ {o.title}
                          </option>
                        ))}
                        {(checkoutPreview.ineligible_offers || []).map((o) => (
                          <option key={`inelig-${o.id}`} value={o.id}>
                            ✕ {o.title} (Not applicable)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                      Have a Coupon Code?
                    </label>
                    <div className="mt-1.5 flex gap-2">
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                        placeholder="Enter promo code (e.g. AXION20)"
                        className="input-editorial flex-1 px-3 py-2 font-mono-num text-xs uppercase"
                      />
                      <button
                        type="button"
                        disabled={!couponInput.trim() || loadingPreview}
                        onClick={() => {
                          setSelectedOfferId(null);
                          setAppliedCouponCode(couponInput.trim().toUpperCase());
                        }}
                        className="rounded-xl border border-[#EF233C]/50 bg-[#EF233C]/15 px-4 py-2 text-xs font-bold text-[#EF233C] transition hover:bg-[#EF233C] hover:text-white disabled:opacity-40"
                      >
                        Apply
                      </button>
                    </div>
                  </div>

                  {Number(checkoutPreview.available_credits) > 0 && (
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs text-[#CBD5E1]">
                        Redeem Credits (Avail: {checkoutPreview.available_credits})
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={Number(checkoutPreview.max_redeemable_credits)}
                        value={creditsToRedeem}
                        onChange={(e) => setCreditsToRedeem(e.target.value)}
                        className="input-editorial w-24 px-2.5 py-1.5 font-mono-num text-xs"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Customer Contact & Pickup */}
              <div className="space-y-3 rounded-2xl border border-white/10 bg-[#141720] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Driver Contact &amp; Handover
                </p>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    placeholder="Full Name"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    className="input-editorial px-3 py-2 text-xs"
                  />
                  <input
                    type="tel"
                    placeholder="Phone Number"
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    className="input-editorial px-3 py-2 font-mono-num text-xs"
                  />
                </div>
                <input
                  type="email"
                  placeholder="Email (optional for invoice)"
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  className="input-editorial px-3 py-2 text-xs"
                />
                {settings?.booking_rules?.allow_pickup_drop !== false && (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      {(["DROP_OFF", "PICKUP_AND_DROP"] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => {
                            setPickupDrop(mode);
                            if (mode === "DROP_OFF") {
                              setPickupLat(null);
                              setPickupLng(null);
                              setGpsNotice("");
                              setPincodeLookupErr("");
                            } else if (
                              mode === "PICKUP_AND_DROP" &&
                              !pickupAddress.trim() &&
                              user?.customer_profile?.address
                            ) {
                              setPickupAddress(user.customer_profile.address);
                              setGpsNotice("Pre-filled from your saved profile address.");
                            }
                          }}
                          className={`rounded-xl border py-2 text-xs font-semibold transition ${
                            pickupDrop === mode
                              ? "border-[#EF233C] bg-[#EF233C]/15 text-white"
                              : "border-white/10 bg-[#0D0F14] text-[#94A3B8]"
                          }`}
                        >
                          {mode === "DROP_OFF" ? "Studio Drop-Off" : "Pickup & Drop"}
                        </button>
                      ))}
                    </div>
                    {pickupDrop === "PICKUP_AND_DROP" && (
                      <div className="space-y-2.5 rounded-xl border border-white/10 bg-[#0D0F14] p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[#CBD5E1]">
                            Pickup Location &amp; Pincode
                          </span>
                          <button
                            type="button"
                            disabled={detectingGps}
                            onClick={() => {
                              if (!navigator.geolocation) {
                                setGpsNotice("GPS not supported in this browser. Enter address & pincode manually.");
                                return;
                              }
                              setDetectingGps(true);
                              setGpsNotice("");
                              navigator.geolocation.getCurrentPosition(
                                async (pos) => {
                                  const latStr = pos.coords.latitude.toFixed(6);
                                  const lngStr = pos.coords.longitude.toFixed(6);
                                  setPickupLat(latStr);
                                  setPickupLng(lngStr);
                                  try {
                                    const geo = await apiRequest<{
                                      address: string;
                                      pincode: string;
                                    }>(`/geo/reverse/?lat=${latStr}&lng=${lngStr}`, { skipAuth: true });
                                    if (geo.address) setPickupAddress(geo.address);
                                    if (geo.pincode) setPickupPincode(geo.pincode);
                                    setGpsNotice("Live GPS location detected.");
                                  } catch {
                                    setGpsNotice("GPS coordinates captured. Please confirm your street/landmark.");
                                  } finally {
                                    setDetectingGps(false);
                                  }
                                },
                                () => {
                                  setDetectingGps(false);
                                  setGpsNotice("Location permission denied — please enter address & pincode manually.");
                                },
                                { enableHighAccuracy: true, timeout: 8000 }
                              );
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-300 transition hover:bg-sky-500/25 disabled:opacity-50"
                          >
                            {detectingGps ? "Detecting GPS..." : "Use Live Location"}
                          </button>
                        </div>

                        {gpsNotice && <p className="text-[11px] text-sky-300">{gpsNotice}</p>}

                        <div className="grid gap-2 sm:grid-cols-3">
                          <input
                            type="text"
                            required
                            placeholder="Pickup Address & Landmark *"
                            value={pickupAddress}
                            onChange={(e) => setPickupAddress(e.target.value)}
                            className="input-editorial px-3 py-2 text-xs sm:col-span-2"
                          />
                          <input
                            type="text"
                            maxLength={6}
                            placeholder="Pincode (6-digit) *"
                            value={pickupPincode}
                            onChange={(e) => {
                              const pc = e.target.value.replace(/\D/g, "").slice(0, 6);
                              setPickupPincode(pc);
                              setPincodeLookupErr("");
                              if (pc.length < 6) {
                                setPickupLat(null);
                                setPickupLng(null);
                              }
                            }}
                            className="input-editorial px-3 py-2 font-mono-num text-xs"
                          />
                        </div>

                        {pincodeLookupErr && (
                          <p className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-amber-200">
                            {pincodeLookupErr}
                          </p>
                        )}

                        {checkoutPreview?.pickup_blocked_reason ? (
                          <p className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-rose-300">
                            {checkoutPreview.pickup_blocked_reason}
                          </p>
                        ) : checkoutPreview?.pickup_free_reason ? (
                          <p className="text-[11px] font-semibold text-emerald-300">
                            {checkoutPreview.pickup_free_reason}
                            {checkoutPreview.pickup_distance_km != null &&
                              ` (${checkoutPreview.pickup_distance_km} km from garage)`}
                          </p>
                        ) : (
                          <p className="text-[11px] text-[#94A3B8]">
                            {checkoutPreview?.pickup_distance_km != null
                              ? `Distance: ${checkoutPreview.pickup_distance_km} km • Pickup Fee: ${currency}${Number(
                                  checkoutPreview.pickup_fee || 0
                                ).toLocaleString()} (${currency}${settings?.pickup_base_fee ?? 49} up to ${
                                  settings?.pickup_base_km ?? 2
                                } km + ${currency}${settings?.pickup_per_km_rate ?? 15}/km)`
                              : `Base Pickup Fee: ${currency}${settings?.pickup_base_fee ?? settings?.pickup_drop_fee ?? 49} + ${currency}${
                                  settings?.pickup_per_km_rate ?? 15
                                }/km after ${settings?.pickup_base_km ?? 2} km`}
                          </p>
                        )}
                        {(checkoutPreview?.amount_for_free_pickup || 0) > 0 && (
                          <p className="text-[11px] font-semibold text-sky-300">
                            Tip: Add {currency}
                            {Number(checkoutPreview?.amount_for_free_pickup || 0).toLocaleString()} more in services/add-ons to unlock FREE Pickup &amp; Drop!
                          </p>
                        )}
                      </div>
                    )}
                  </>
                )}

                {settings?.enabled_payment_methods && settings.enabled_payment_methods.length > 0 && (
                  <div>
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                      Payment Method
                    </label>
                    <div className="mt-1.5 grid grid-cols-2 gap-2">
                      {settings.enabled_payment_methods.map((pm) => (
                        <button
                          key={pm}
                          type="button"
                          onClick={() => setPaymentMethod(pm)}
                          className={`rounded-xl border py-2 text-xs font-semibold transition ${
                            paymentMethod === pm
                              ? "border-[#EF233C] bg-[#EF233C]/15 text-white"
                              : "border-white/10 bg-[#0D0F14] text-[#94A3B8]"
                          }`}
                        >
                          {pm.replaceAll("_", " ")}
                        </button>
                      ))}
                    </div>

                    {(paymentMethod === "ONLINE" || paymentMethod === "DEPOSIT") && (
                      <div className="mt-3 space-y-3 rounded-xl border border-emerald-500/30 bg-[#0D0F14] p-3.5">
                        {paymentMethod === "DEPOSIT" && (
                          <div className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs">
                            <div className="flex items-center justify-between font-bold text-amber-200">
                              <span>Advance Deposit ({depositPercent}%)</span>
                              <span className="font-mono-num">
                                {currency}
                                {depositAmount.toLocaleString()}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-[11px] text-[#CBD5E1]">
                              <span>Remaining Pay at Garage</span>
                              <span className="font-mono-num">
                                {currency}
                                {Math.max(0, Number((totalAmount - depositAmount).toFixed(2))).toLocaleString()}
                              </span>
                            </div>
                          </div>
                        )}

                        <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-start">
                          <div className="shrink-0 rounded-xl bg-white p-2 shadow-md">
                            {upiQrData?.qr_svg_data_url ? (
                              <img
                                src={upiQrData.qr_svg_data_url}
                                alt="Garage UPI QR Code"
                                className="h-32 w-32 object-contain"
                              />
                            ) : (
                              <div className="flex h-32 w-32 items-center justify-center text-[11px] text-slate-500">
                                Loading QR...
                              </div>
                            )}
                          </div>
                          <div className="flex-1 space-y-2 text-center sm:text-left">
                            <div>
                              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                                {paymentMethod === "DEPOSIT"
                                  ? `Scan & Pay ${currency}${depositAmount.toLocaleString()} Deposit`
                                  : `Scan & Pay ${currency}${totalAmount.toLocaleString()} Online`}
                              </p>
                              <p className="mt-0.5 text-[11px] text-[#94A3B8]">
                                GPay, PhonePe, Paytm, BHIM UPI accepted
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                              <span className="rounded-lg border border-white/10 bg-[#141720] px-2.5 py-1 font-mono-num text-[11px] text-white">
                                {upiQrData?.upi_id || settings?.upi_id || "axionautoworks@okaxis"}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const idToCopy =
                                    upiQrData?.upi_id || settings?.upi_id || "axionautoworks@okaxis";
                                  navigator.clipboard?.writeText(idToCopy).catch(() => {});
                                  setCopiedUpi(true);
                                  window.setTimeout(() => setCopiedUpi(false), 1800);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-[#CBD5E1] hover:bg-white/10"
                              >
                                <Copy className="h-3 w-3" />
                                {copiedUpi ? "Copied" : "Copy UPI"}
                              </button>
                              {upiQrData?.upi_uri && (
                                <a
                                  href={upiQrData.upi_uri}
                                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                                >
                                  Open UPI App
                                </a>
                              )}
                            </div>
                            <div>
                              <input
                                type="text"
                                value={paymentReference}
                                onChange={(e) => setPaymentReference(e.target.value)}
                                placeholder="Enter 12-digit UPI / UTR Ref No. (after paying)"
                                className="input-editorial px-3 py-2 font-mono-num text-xs"
                              />
                              <p className="mt-1 text-[10px] text-[#64748B]">
                                Garage owner verifies your UTR and marks payment Paid on confirmation.
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={submitBooking}
                className="btn-primary flex w-full items-center justify-center gap-2 py-3.5 text-sm font-bold disabled:opacity-60"
              >
                <span>{submitting ? "Confirming..." : "Confirm Booking"}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Offer Not Applicable Pop-up Modal */}
      {ineligibleOfferPopup && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="offer-ineligible-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#EF233C]/40 bg-[#141720] p-5 text-white shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EF233C]/15 text-[#EF233C]">
                  <AlertCircle className="h-5 w-5" />
                </div>
                <div>
                  <h3 id="offer-ineligible-title" className="font-display text-base font-bold text-white">
                    Offer Not Applicable
                  </h3>
                  <p className="text-xs font-medium text-amber-300">{ineligibleOfferPopup.title}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIneligibleOfferPopup(null)}
                className="rounded-lg p-1 text-[#94A3B8] transition hover:bg-white/10 hover:text-white"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2 rounded-xl border border-white/10 bg-[#0D0F14] p-3.5 text-xs">
              <p className="font-semibold text-white">
                This offer is not applicable on your selected service.
              </p>
              <p className="text-[#94A3B8]">
                Reason: <span className="text-rose-300">{ineligibleOfferPopup.reason}</span>
              </p>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setIneligibleOfferPopup(null);
                  setStep(2);
                }}
                className="btn-primary flex-1 py-2.5 text-xs font-bold"
              >
                Change Service
              </button>
              <button
                type="button"
                onClick={() => setIneligibleOfferPopup(null)}
                className="flex-1 rounded-xl border border-white/15 bg-white/5 py-2.5 text-xs font-semibold text-[#CBD5E1] transition hover:bg-white/10"
              >
                Continue Without Offer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
