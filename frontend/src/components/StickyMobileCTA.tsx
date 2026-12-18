import React from "react";
import { NavLink, useLocation } from "react-router-dom";
import { CalendarCheck2, Gift, Home, ShieldCheck, User, Wallet } from "lucide-react";
import { useAuth } from "../context/AuthContext";

/**
 * Native-style mobile bottom 5-tab navigation dock:
 * Home | Bookings | Offers | Wallet | Profile (or Console for staff)
 */
export const StickyMobileCTA: React.FC = () => {
  const location = useLocation();
  const { isAuthenticated, isGarageStaff } = useAuth();

  if (location.pathname.startsWith("/owner")) {
    return null;
  }

  const profilePath = isGarageStaff ? "/owner" : isAuthenticated ? "/dashboard" : "/login";
  const profileLabel = isGarageStaff ? "Console" : "Profile";
  const ProfileIcon = isGarageStaff ? ShieldCheck : User;

  return (
    <nav
      aria-label="Mobile app navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#0A0B0E]/95 text-[#8E95A5] backdrop-blur-xl pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <div className="mx-auto grid h-16 max-w-lg grid-cols-5 items-center px-1">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-1 py-1 text-[10px] font-semibold transition-colors ${
              isActive ? "text-[#EF233C]" : "text-[#8E95A5] active:text-white"
            }`
          }
        >
          <Home className="h-[18px] w-[18px]" />
          <span>Home</span>
        </NavLink>

        <NavLink
          to="/track"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-1 py-1 text-[10px] font-semibold transition-colors ${
              isActive ? "text-[#EF233C]" : "text-[#8E95A5] active:text-white"
            }`
          }
        >
          <CalendarCheck2 className="h-[18px] w-[18px]" />
          <span>Bookings</span>
        </NavLink>

        <NavLink
          to="/offers"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-1 py-1 text-[10px] font-semibold transition-colors ${
              isActive ? "text-[#EF233C]" : "text-[#8E95A5] active:text-white"
            }`
          }
        >
          <Gift className="h-[18px] w-[18px]" />
          <span>Offers</span>
        </NavLink>

        <NavLink
          to="/credits"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-1 py-1 text-[10px] font-semibold transition-colors ${
              isActive ? "text-[#EF233C]" : "text-[#8E95A5] active:text-white"
            }`
          }
        >
          <Wallet className="h-[18px] w-[18px]" />
          <span>Wallet</span>
        </NavLink>

        <NavLink
          to={profilePath}
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-1 py-1 text-[10px] font-semibold transition-colors ${
              isActive ? "text-[#EF233C]" : "text-[#8E95A5] active:text-white"
            }`
          }
        >
          <ProfileIcon className="h-[18px] w-[18px]" />
          <span>{profileLabel}</span>
        </NavLink>
      </div>
    </nav>
  );
};
