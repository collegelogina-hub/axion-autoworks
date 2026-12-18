import React from "react";
import { Link } from "react-router-dom";
import { Mail, MapPin, Phone } from "lucide-react";
import { AxionLogo } from "./AxionLogo";
import { InstallAppButton } from "./InstallAppBanner";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/SettingsContext";

export const Footer: React.FC = () => {
  const { settings } = useSettings();
  const { isAuthenticated, isGarageStaff } = useAuth();
  const garageName = settings?.garage_name || "Axion Autoworks";
  const phoneVal = settings?.phone || "+91 98450 24680";
  const emailVal = settings?.email || "concierge@axionautoworks.local";
  const addressVal = settings?.address || "Plot 42, Motorcraft Tech Park, Indiranagar, Bengaluru";
  const mapsHref = settings?.google_maps_url || `https://maps.google.com/?q=${encodeURIComponent(addressVal)}`;

  return (
    <footer
      id="contact"
      className="border-t border-[#24272B] bg-[#090A0D] text-[#D6D3CD] pb-24 md:pb-12"
    >
      <div className="mx-auto grid max-w-[1400px] gap-10 px-4 py-14 sm:px-6 md:grid-cols-12 lg:px-10">
        <div className="md:col-span-5">
          <Link to="/" className="inline-flex items-center">
            <AxionLogo variant="dark" size="lg" brandName={garageName} />
          </Link>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-[#9DA2A7]">
            {settings?.tagline || "Precision Detailing, Diagnostics & Mechanical Care"}
          </p>
          <div className="mt-6 space-y-2.5 text-sm text-[#9DA2A7]">
            <p className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#EF233C]" />
              <a
                href={mapsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="transition-colors hover:text-[#F8FAFC]"
              >
                {addressVal}
              </a>
            </p>
            <p className="flex items-center gap-2.5">
              <Phone className="h-4 w-4 shrink-0 text-[#EF233C]" />
              <a
                href={`tel:${phoneVal.replace(/\s+/g, "")}`}
                className="font-mono-num transition-colors hover:text-[#F8FAFC]"
              >
                {phoneVal}
              </a>
            </p>
            <p className="flex items-center gap-2.5">
              <Mail className="h-4 w-4 shrink-0 text-[#EF233C]" />
              <a
                href={`mailto:${emailVal}`}
                className="transition-colors hover:text-[#F8FAFC]"
              >
                {emailVal}
              </a>
            </p>
          </div>
          <InstallAppButton variant="dark" className="mt-5" />
        </div>

        <div className="md:col-span-3">
          <h4 className="font-display text-xs font-semibold uppercase tracking-[0.18em] text-[#F8FAFC]">
            Workshop &amp; Services
          </h4>
          <ul className="mt-4 space-y-2.5 text-sm text-[#9DA2A7]">
            <li>
              <Link to="/services" className="hover:text-[#F8FAFC] transition-colors">
                Service Catalogue
              </Link>
            </li>
            <li>
              <Link to="/book" className="hover:text-[#F8FAFC] transition-colors">
                Book Appointment
              </Link>
            </li>
            <li>
              <Link to="/advisor" className="hover:text-[#F8FAFC] transition-colors">
                Smart Service Advisor
              </Link>
            </li>
            <li>
              <Link to="/offers" className="hover:text-[#F8FAFC] transition-colors">
                Offers &amp; Rewards
              </Link>
            </li>
            <li>
              <Link to="/track" className="hover:text-[#F8FAFC] transition-colors">
                Track Vehicle Status
              </Link>
            </li>
          </ul>
        </div>

        <div className="md:col-span-4">
          <h4 className="font-display text-xs font-semibold uppercase tracking-[0.18em] text-[#F8FAFC]">
            Account &amp; Policy
          </h4>
          <ul className="mt-4 space-y-2.5 text-sm text-[#9DA2A7]">
            <li>
              <Link
                to={isAuthenticated ? (isGarageStaff ? "/owner" : "/dashboard") : "/login"}
                className="hover:text-[#F8FAFC] transition-colors"
              >
                {isAuthenticated
                  ? isGarageStaff
                    ? "Workshop Console"
                    : "My Garage Dashboard"
                  : "Customer Sign In"}
              </Link>
            </li>
            <li>
              <Link to="/credits" className="hover:text-[#F8FAFC] transition-colors">
                Loyalty Credits Wallet
              </Link>
            </li>
            {(!isAuthenticated || isGarageStaff) && (
              <li>
                <Link to="/owner" className="hover:text-[#EF233C] transition-colors">
                  Owner &amp; Staff Console
                </Link>
              </li>
            )}
            <li className="pt-2 text-xs leading-relaxed text-[#85898D]">
              {settings?.cancellation_policy ||
                "Free cancellation or rescheduling up to 4 hours prior."}
            </li>
            <li className="flex flex-wrap gap-x-4 gap-y-1.5 pt-2 text-xs">
              <Link to="/privacy-policy" className="hover:text-[#F8FAFC] transition-colors">
                Privacy Policy
              </Link>
              <Link to="/terms" className="hover:text-[#F8FAFC] transition-colors">
                Terms &amp; Conditions
              </Link>
              <Link to="/refund-policy" className="hover:text-[#F8FAFC] transition-colors">
                Refund Policy
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-[#1E2125] px-4 pt-6 text-center text-xs text-[#85898D]">
        &copy; {new Date().getFullYear()} {garageName}. Built for precision vehicle care.
      </div>
    </footer>
  );
};
