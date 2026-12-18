import React from "react";

interface VehicleIconProps {
  type?: string | null;
  className?: string;
}

/**
 * Renders distinct, matched-stroke vehicle category icons across the whole platform:
 * - car: Sleek sedan silhouette
 * - suv / 4x4: Boxy 4x4 SUV silhouette
 * - bike / motorcycle: Sport motorcycle silhouette
 * - scooter / moped: Step-through scooter silhouette
 */
export const VehicleIcon: React.FC<VehicleIconProps> = ({ type, className = "h-5 w-5" }) => {
  const key = (type || "car").toLowerCase();

  if (key.includes("scooter") || key.includes("moped")) {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <circle cx="6.5" cy="17.5" r="2.5" />
        <circle cx="17.5" cy="17.5" r="2.5" />
        <path d="M9 17.5h4.5c1.5 0 2.5-1.2 2.5-2.8V10l-2-4h-2" />
        <path d="M5 14.5c.8-1.8 2.4-2.5 4.2-2.5H12v2.5H9.5" />
        <path d="M13 6h3.2" />
      </svg>
    );
  }

  if (key.includes("bike") || key.includes("moto")) {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <circle cx="5.5" cy="16.5" r="3" />
        <circle cx="18.5" cy="16.5" r="3" />
        <path d="M8.5 16.5h4.2l3.1-5.5" />
        <path d="M7.5 11.5l3.2-.5 3.3 2.5 2.5-4.5h2" />
        <path d="M14.5 7.5h2.5" />
        <path d="M5.5 13.5l2.5-2" />
      </svg>
    );
  }

  if (key.includes("suv") || key.includes("4x4")) {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <path d="M3 16v-4.5c0-.8.5-1.5 1.2-1.8L6 9l2.2-3.5c.4-.6 1-.9 1.7-.9h6.6c.8 0 1.5.5 1.8 1.2L20 9.5l1.2.6c.5.2.8.8.8 1.4V16h-2" />
        <circle cx="7" cy="16.5" r="2.2" />
        <circle cx="17" cy="16.5" r="2.2" />
        <path d="M9.2 16.5h5.6" />
        <path d="M3 16h1.8" />
        <path d="M7.5 9.5h9.8" />
      </svg>
    );
  }

  // Default: sleek Car silhouette
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M19 16h2v-3.2c0-.9-.5-1.7-1.4-2.1L17 9.5l-2.4-3.3C14 5.4 13.1 5 12.1 5H8.5C7.4 5 6.4 5.5 5.8 6.4L3.8 9.6l-.8.4c-.6.3-1 .9-1 1.6V16h2.2" />
      <circle cx="6.8" cy="16.5" r="2.2" />
      <circle cx="16.8" cy="16.5" r="2.2" />
      <path d="M9 16.5h5.6" />
      <path d="M5.5 9.8h11" />
    </svg>
  );
};
