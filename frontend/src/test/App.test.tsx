import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import App from "../App";

describe("Axion Autoworks Frontend", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/settings/public/")) {
          return new Response(
            JSON.stringify({
              garage_name: "Axion Autoworks",
              tagline: "Precision Detailing, Diagnostics & Mechanical Care",
              logo_url: null,
              address: "Plot 42, Bengaluru",
              google_maps_url: "https://maps.google.com",
              phone: "+91 98450 24680",
              email: "concierge@axionautoworks.local",
              currency_symbol: "₹",
              currency_code: "INR",
              tax_percentage: "18.00",
              opening_hours: { "0": { open: "09:00", close: "20:00", is_closed: false } },
              holidays: [],
              slot_interval_minutes: 30,
              max_concurrent_bookings: 3,
              booking_lead_time_minutes: 30,
              enabled_payment_methods: ["PAY_AT_GARAGE"],
              require_payment_before_booking: false,
              deposit_percentage: "25.00",
              cancellation_policy: "Free cancellation 4 hours before.",
              booking_rules: {},
              online_gateway_configured: false,
              whatsapp_configured: false,
            }),
            { status: 200 }
          );
        }
        if (url.includes("/catalog/vehicle-types/")) {
          return new Response(
            JSON.stringify([{ id: 1, name: "Car", slug: "car", icon: "car", is_active: true, sort_order: 1 }]),
            { status: 200 }
          );
        }
        if (url.includes("/catalog/categories/")) {
          return new Response(
            JSON.stringify([
              {
                id: 1,
                name: "Car Washing",
                slug: "car-washing",
                description: "Snow foam wash",
                icon: "droplets",
                sort_order: 1,
                is_active: true,
                service_count: 1,
              },
            ]),
            { status: 200 }
          );
        }
        if (url.includes("/catalog/services/")) {
          return new Response(
            JSON.stringify([
              {
                id: 1,
                category: 1,
                category_name: "Car Washing",
                category_slug: "car-washing",
                name: "Precision Snow Foam Car Wash",
                slug: "precision-snow-foam-car-wash",
                description: "Two-bucket foam wash.",
                compatible_vehicle_types: [1],
                compatible_vehicle_type_details: [
                  { id: 1, name: "Car", slug: "car", icon: "car", is_active: true, sort_order: 1 },
                ],
                pricing_type: "FIXED",
                base_price: "799.00",
                estimated_duration_minutes: 45,
                included_work: ["Snow foam pre-wash"],
                image: null,
                image_url: "/images/service-wash.jpg",
                resolved_image_url: "/images/service-wash.jpg",
                addons: [],
                is_popular: true,
                is_active: true,
              },
            ]),
            { status: 200 }
          );
        }
        if (url.includes("/reviews/")) {
          return new Response(JSON.stringify([]), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      })
    );
  });

  it("renders homepage branding, dynamic service pricing from API, and booking CTA", async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getAllByText(/Axion Autoworks/i).length).toBeGreaterThan(0);
    });
    await waitFor(() => {
      expect(screen.getAllByText(/Precision Snow Foam Car Wash/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/₹799/i).length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText(/Book a Service/i).length).toBeGreaterThan(0);
  });
});
