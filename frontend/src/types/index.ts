export type UserRole = "OWNER" | "MANAGER" | "TECHNICIAN" | "CUSTOMER";

export interface CustomerProfile {
  address: string;
  pickup_notes: string;
  preferred_contact: "EMAIL" | "PHONE";
  whatsapp_phone: string;
  whatsapp_opt_in: boolean;
  maintenance_reminders_enabled: boolean;
  updated_at: string;
}

export interface StaffProfile {
  id: number;
  display_name: string;
  specialty: string;
  assigned_bay: number | null;
  assigned_bay_name: string | null;
  working_days: number[];
  shift_start: string;
  shift_end: string;
  is_available: boolean;
  can_manage_bookings: boolean;
  can_manage_catalog: boolean;
  can_manage_settings: boolean;
  email?: string;
  role?: UserRole;
  phone?: string;
  is_active?: boolean;
}

export interface User {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  phone: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  customer_profile?: CustomerProfile;
  staff_profile?: StaffProfile;
}

export interface DayHours {
  open: string;
  close: string;
  is_closed: boolean;
}

export interface FlagshipOfferConfig {
  is_active: boolean;
  badge: string;
  line1: string;
  line2: string;
  highlight: string;
  subtitle: string;
  cta_label: string;
  cta_to: string;
}

export interface AmcPlan {
  id: number;
  name: string;
  badge: string;
  price: string;
  duration_months: number;
  perks: string[];
  is_active?: boolean;
}

export interface PublicBusinessSettings {
  garage_name: string;
  tagline: string;
  logo_url: string | null;
  brand_color?: string;
  default_theme?: "dark" | "light";
  address: string;
  google_maps_url: string;
  google_review_url?: string;
  gstin?: string;
  phone: string;
  email: string;
  currency_symbol: string;
  currency_code: string;
  tax_percentage: string;
  opening_hours: Record<string, DayHours>;
  holidays: Array<string | { date: string; name?: string }>;
  slot_interval_minutes: number;
  max_concurrent_bookings: number;
  booking_lead_time_minutes: number;
  enabled_payment_methods: Array<"PAY_AT_GARAGE" | "ONLINE" | "DEPOSIT">;
  require_payment_before_booking: boolean;
  deposit_percentage: string;
  cancellation_policy: string;
  booking_rules: {
    max_advance_days?: number;
    allow_guest_booking?: boolean;
    allow_pickup_drop?: boolean;
    sound_notifications_enabled?: boolean;
    free_cancellation_hours?: number;
  };
  online_gateway_configured: boolean;
  whatsapp_configured: boolean;
  upi_id?: string;
  upi_payee_name?: string;
  flagship_offer?: FlagshipOfferConfig;
  pickup_drop_fee?: string;
  free_pickup_min_bill?: string;
  garage_lat?: string;
  garage_lng?: string;
  garage_pincode?: string;
  pickup_base_fee?: string;
  pickup_base_km?: string;
  pickup_per_km_rate?: string;
  pickup_max_radius_km?: string;
  pickup_allowed_pincodes?: string;
  free_pickup_for_pass_holders?: boolean;
  require_pickup_pin_for_arrived?: boolean;
  google_review_bonus_credits?: number;
}

export interface VehicleType {
  id: number;
  name: string;
  slug: string;
  icon: string;
  is_active: boolean;
  sort_order: number;
}

export interface ServiceCategory {
  id: number;
  name: string;
  slug: string;
  description: string;
  icon: string;
  sort_order: number;
  is_active: boolean;
  service_count: number;
}

export interface ServiceAddOn {
  id: number;
  service: number;
  name: string;
  description: string;
  price: string;
  duration_minutes: number;
  is_active: boolean;
}

export interface Service {
  id: number;
  category: number;
  category_name: string;
  category_slug: string;
  name: string;
  slug: string;
  description: string;
  compatible_vehicle_types: number[];
  compatible_vehicle_type_details: VehicleType[];
  pricing_type: "FIXED" | "STARTING_FROM";
  base_price: string;
  estimated_duration_minutes: number;
  included_work: string[];
  image: string | null;
  image_url: string;
  resolved_image_url: string | null;
  addons: ServiceAddOn[];
  is_popular: boolean;
  is_active: boolean;
}

export interface Review {
  id: number;
  booking: string | null;
  customer_name: string;
  vehicle_label: string;
  rating: number;
  comment: string;
  is_published: boolean;
  created_at: string;
}

export interface AvailableSlot {
  start_time: string;
  end_time: string;
  bay_name: string;
  status?: "available" | "booked";
  is_available?: boolean;
  remaining_bays?: number;
}

export interface AvailabilityResponse {
  date: string;
  is_closed: boolean;
  duration_minutes?: number;
  slots: AvailableSlot[];
}

export type BookingStatus =
  | "PENDING"
  | "ACCEPTED"
  | "REJECTED"
  | "RESCHEDULED"
  | "ARRIVED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";

export type PaymentMethod = "PAY_AT_GARAGE" | "ONLINE" | "DEPOSIT";
export type PaymentStatus = "PENDING" | "PARTIAL" | "PAID" | "REFUNDED";

export interface BookingServiceItem {
  id: number;
  service: number | null;
  service_name_snapshot: string;
  unit_price_snapshot?: string;
  base_price_snapshot?: string;
  duration_minutes_snapshot?: number;
  duration_snapshot?: number;
  selected_addons_snapshot?: Array<{
    id: number;
    name: string;
    price: string;
    duration_minutes: number;
  }>;
  addons_snapshot?: Array<{
    id?: number;
    name: string;
    price: string | number;
    duration_minutes?: number;
  }>;
  warranty_label?: string;
  line_total: string;
}

export interface BookingActivity {
  id: number;
  action: string;
  from_status: string;
  to_status: string;
  note: string;
  metadata: Record<string, unknown>;
  actor_name: string;
  created_at: string;
}

export interface Invoice {
  id: string;
  invoice_number: string;
  booking_reference: string;
  customer_name: string;
  customer_phone: string;
  customer_snapshot?: { name?: string; phone?: string; email?: string };
  vehicle_snapshot?: Record<string, string>;
  payment_status: PaymentStatus;
  payment_method: PaymentMethod;
  line_items_snapshot: Array<{
    service_name: string;
    unit_price: string;
    duration_minutes: number;
    addons: Array<{ name: string; price: string }>;
    line_total: string;
  }>;
  subtotal?: string;
  subtotal_amount?: string;
  discount_amount?: string;
  offer_discount: string;
  credits_redeemed: string;
  credits_discount_amount: string;
  pickup_fee?: string;
  pickup_distance_km?: number | null;
  pickup_free_reason?: string;
  pickup_blocked_reason?: string;
  amount_for_free_pickup?: number;
  tax_rate: string;
  tax_amount: string;
  total_amount: string;
  amount_paid: string;
  balance_due: string;
  credits_earned: string;
  is_finalized: boolean;
  finalized_at: string | null;
  issued_at: string;
}

export interface Booking {
  id: string;
  booking_reference: string;
  customer?: number | null;
  guest_name: string;
  guest_phone: string;
  guest_email: string;
  vehicle?: number | null;
  vehicle_snapshot: {
    vehicle_type: string;
    vehicle_type_slug: string;
    brand: string;
    model: string;
    registration_number?: string;
    fuel_type?: string;
    size_category?: string;
  };
  scheduled_date: string;
  start_time: string;
  end_time: string;
  total_duration_minutes: number;
  assigned_bay?: number | null;
  assigned_bay_name: string | null;
  assigned_staff?: number | null;
  assigned_staff_name?: string | null;
  status: BookingStatus;
  pickup_drop_preference: "DROP_OFF" | "PICKUP_AND_DROP";
  pickup_address?: string;
  pickup_pincode?: string;
  pickup_lat?: string | number | null;
  pickup_lng?: string | number | null;
  pickup_distance_km?: number | null;
  pickup_fee?: string;
  pickup_pin?: string;
  drop_pin?: string;
  has_pickup_pin?: boolean;
  has_drop_pin?: boolean;
  pickup_pin_verified?: boolean;
  drop_pin_verified?: boolean;
  pickup_pin_attempts?: number;
  drop_pin_attempts?: number;
  pickup_pin_locked_until?: string | null;
  drop_pin_locked_until?: string | null;
  customer_push_enabled?: boolean;
  before_photo?: string;
  after_photo?: string;
  photo_note?: string;
  photos_updated_at?: string;
  google_review_claim?: {
    status: "PENDING" | "APPROVED" | "REJECTED" | "REVOKED";
    reviewer_name: string;
    screenshot?: string;
    reward_credits: number;
    claimed_at?: string;
    verified_at?: string | null;
    verified_by?: string | null;
  };
  extra_item_requests?: Array<{
    id: number;
    name: string;
    price: number;
    qty: number;
    duration_minutes?: number;
    warranty_label?: string;
    reason: string;
    photo?: string;
    inventory_item_id?: number | null;
    status: "PENDING" | "APPROVED" | "REJECTED" | "WITHDRAWN";
    requested_by?: string;
    requested_at?: string;
    responded_at?: string | null;
    responded_by?: string | null;
    customer_note?: string;
  }>;
  problem_description: string;
  customer_notes: string;
  internal_notes?: string;
  rejection_reason: string;
  reschedule_requested_date: string | null;
  reschedule_requested_time: string | null;
  reschedule_request_note: string;
  subtotal?: string;
  subtotal_amount?: string;
  discount_amount?: string;
  applied_offer?: number | null;
  applied_customer_offer?: number | null;
  offer_snapshot?: {
    id?: number;
    title?: string;
    offer_type?: string;
    discount_type?: string;
    discount_value?: string;
  };
  offer_discount_amount?: string;
  credits_redeemed?: string;
  credits_discount_amount?: string;
  credits_earned?: string;
  tax_amount: string;
  total_amount: string;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  payment_reference?: string;
  items: BookingServiceItem[];
  activities: BookingActivity[];
  inspection_checklist?: Array<{
    item: string;
    status: "PENDING" | "OK" | "ATTENTION" | "REPLACED";
    note?: string;
  }>;
  pickup_dispatch?: {
    driver_name: string;
    driver_phone: string;
    stage: string;
    odometer_km?: string;
    fuel_level?: string;
    delivered_at?: string | null;
    updated_at: string;
  };
  invoice?: Invoice;
  whatsapp_logs?: WhatsAppMessageLog[];
  created_at: string;
  updated_at: string;
}

export interface Vehicle {
  id: number;
  vehicle_type: number;
  vehicle_type_name: string;
  vehicle_type_slug: string;
  brand: string;
  model: string;
  registration_number: string;
  fuel_type: string;
  size_category: string;
  last_serviced_at: string | null;
  mileage_km: number | null;
  created_at: string;
}

export interface MaintenanceReminder {
  vehicle_id: number;
  vehicle_label: string;
  registration_number: string;
  last_service_date: string | null;
  days_since_service: number | null;
  due_status: "DUE_SOON" | "HEALTHY" | "UNRECORDED";
  message: string;
}

export interface OwnerOverview {
  date: string;
  todays_bookings: number;
  pending_requests: number;
  accepted_bookings: number;
  vehicles_in_service: number;
  completed_jobs: number;
  cancelled_bookings: number;
  todays_revenue: string;
  total_paid_revenue?: string;
  todays_expenses?: string;
  total_expenses?: string;
  net_profit?: string;
  revenue_last_7_days?: string;
  revenue_last_30_days?: string;
  expenses_last_30_days?: string;
  net_profit_30_days?: string;
  profit_margin_30_days?: number;
  top_services?: Array<{ name: string; count: number; revenue: string }>;
  technician_leaderboard?: Array<{ name: string; completed_jobs: number; active_jobs: number; revenue: string }>;
  low_stock_count?: number;
  currency_symbol: string;
  total_bays_capacity: number;
  available_capacity_now: number;
  selected_date?: string;
  selected_bookings_total?: number;
  selected_completed?: number;
  selected_cancelled?: number;
  selected_in_progress?: number;
  selected_pending?: number;
  selected_revenue?: string;
  selected_pending_revenue?: string;
  prev_day_revenue?: string;
  selected_expenses?: string;
  selected_top_services?: Array<{ name: string; count: number; revenue: string }>;
  upcoming_appointments: Booking[];
}

export interface ServiceBay {
  id: number;
  name: string;
  code: string;
  supported_vehicle_types: number[];
  is_active: boolean;
  notes: string;
}

export interface BlockedSlot {
  id: number;
  date: string;
  start_time: string | null;
  end_time: string | null;
  service_bay: number | null;
  bay_name: string | null;
  reason: string;
  is_holiday: boolean;
}

export interface RecommendationResponse {
  disclaimer: string;
  engine: string;
  recommendations: Array<{
    service: Service;
    score: number;
    reasons: string[];
  }>;
}

export interface NotificationLog {
  id: number;
  booking_reference: string | null;
  recipient_email: string;
  recipient_phone: string;
  event_type: string;
  channel: "EMAIL" | "WHATSAPP";
  status: "PENDING" | "SENT" | "FAILED" | "DISABLED";
  subject: string;
  body: string;
  error_message: string;
  created_at: string;
}

export type OfferType =
  | "PERCENTAGE"
  | "FIXED_AMOUNT"
  | "FIRST_SERVICE_REWARD"
  | "NEXT_SERVICE_DISCOUNT"
  | "LOYALTY_REWARD"
  | "CAMPAIGN";

export interface Offer {
  id: number;
  title: string;
  slug: string;
  coupon_code?: string;
  description: string;
  image_url: string;
  resolved_image_url: string | null;
  offer_type: OfferType;
  discount_type: "PERCENTAGE" | "FIXED";
  discount_value: string;
  min_bill_amount: string;
  max_discount_amount: string | null;
  start_at: string;
  end_at: string;
  is_active: boolean;
  lifecycle_status: "ACTIVE" | "SCHEDULED" | "EXPIRED" | "INACTIVE";
  total_usage_limit: number | null;
  times_used: number;
  per_customer_limit: number;
  qualification_validity_days: number | null;
  customer_eligibility_rule: "ALL" | "NEW_CUSTOMERS" | "RETURNING_CUSTOMERS" | "QUALIFIED_ONLY";
  eligible_services: number[];
  eligible_service_names: string[];
  eligible_vehicle_types: number[];
  eligible_vehicle_type_names: string[];
  trigger_service_categories: number[];
  trigger_category_names: string[];
  qualified_count: number;
  redeemed_count: number;
  is_eligible_for_me?: boolean;
  eligibility_reason?: string;
  preview_discount?: string;
}

export interface CustomerOffer {
  id: number;
  offer: Offer;
  source_booking_reference: string | null;
  status: "QUALIFIED" | "REDEEMED" | "EXPIRED";
  qualified_at: string;
  expires_at: string | null;
  redeemed_at: string | null;
  times_used: number;
  message: string;
}

export interface PublicOffersResponse {
  available_offers: Offer[];
  qualified_offers: CustomerOffer[];
  redeemed_offers: CustomerOffer[];
  expired_offers: Offer[];
}

export interface LoyaltyConfiguration {
  id: number;
  is_enabled: boolean;
  spend_unit_amount: string;
  credits_per_unit: string;
  credit_monetary_value: string;
  eligible_services: number[];
  eligible_service_names: string[];
  min_qualifying_transaction: string;
  max_redemption_percent: string;
  max_credits_per_transaction: string | null;
  min_redemption_balance: string;
  credit_expiry_days: number | null;
  allow_combine_with_offers: boolean;
  earn_on_discounted_bills: boolean;
  earn_on_taxes: boolean;
}

export interface CreditTransaction {
  id: string;
  transaction_type: "EARNED" | "REDEEMED" | "EXPIRED" | "REVERSED" | "ADJUSTMENT";
  status: "COMPLETED" | "PENDING" | "CANCELLED";
  amount: string;
  remaining_amount: string;
  balance_after: string;
  booking_reference: string | null;
  invoice_number: string | null;
  expires_at: string | null;
  description: string;
  created_at: string;
}

export interface CustomerWalletResponse {
  wallet: {
    available_balance: string;
    reserved_balance: string;
    lifetime_earned: string;
    lifetime_redeemed: string;
    updated_at: string;
  };
  expiring_within_30_days: string;
  config: LoyaltyConfiguration;
  transactions: CreditTransaction[];
}

export interface IneligibleOffer extends Offer {
  ineligible_reason?: string;
}

export interface CheckoutPreviewResponse {
  subtotal?: string;
  subtotal_amount?: string;
  discount_amount?: string;
  applied_offer_id: number | null;
  applied_offer_title: string | null;
  offer_ineligible_reason?: string;
  rejected_offer_title?: string;
  offer_discount_amount: string;
  available_credits: string;
  max_redeemable_credits: string;
  credit_monetary_value: string;
  max_redemption_percent: string;
  redemption_blocked_reason: string;
  credits_redeemed: string;
  credits_discount_amount: string;
  pickup_fee?: string;
  pickup_distance_km?: number | null;
  pickup_free_reason?: string;
  pickup_blocked_reason?: string;
  amount_for_free_pickup?: number;
  tax_rate: string;
  tax_amount: string;
  total_amount: string;
  eligible_offers: Offer[];
  ineligible_offers?: IneligibleOffer[];
}

export interface WhatsAppMessageLog {
  id: string;
  booking_reference: string;
  invoice_number: string | null;
  recipient_phone: string;
  template_name: string;
  payload_snapshot: Record<string, string>;
  status: "QUEUED" | "SENT" | "FAILED" | "UNCONFIGURED";
  provider: string;
  provider_message_id: string;
  error_message: string;
  attempt_count: number;
  created_at: string;
  updated_at: string;
}
