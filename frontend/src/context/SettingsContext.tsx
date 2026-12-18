import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest } from "../api/client";
import type { PublicBusinessSettings, VehicleType } from "../types";
import { applyBrandToDocument } from "../utils/brandFavicon";
import { useTheme } from "./ThemeContext";

interface SettingsContextValue {
  settings: PublicBusinessSettings | null;
  vehicleTypes: VehicleType[];
  loading: boolean;
  reloadSettings: () => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { setTheme } = useTheme();
  const [settings, setSettings] = useState<PublicBusinessSettings | null>(null);
  const [vehicleTypes, setVehicleTypes] = useState<VehicleType[]>([]);
  const [loading, setLoading] = useState(true);

  const reloadSettings = useCallback(async () => {
    try {
      const [s, vt] = await Promise.all([
        apiRequest<PublicBusinessSettings>("/settings/public/", { skipAuth: true }),
        apiRequest<VehicleType[]>("/catalog/vehicle-types/", { skipAuth: true }),
      ]);
      setSettings(s);
      setVehicleTypes(vt);
      if (s) {
        applyBrandToDocument(s);
        try {
          if (!localStorage.getItem("axion_theme") && (s.default_theme === "light" || s.default_theme === "dark")) {
            setTheme(s.default_theme);
          }
        } catch {
          // ignore storage errors
        }
      }
    } catch {
      // Handled gracefully by UI error/empty states
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reloadSettings();
  }, [reloadSettings]);

  return (
    <SettingsContext.Provider value={{ settings, vehicleTypes, loading, reloadSettings }}>
      {children}
    </SettingsContext.Provider>
  );
};

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used inside SettingsProvider");
  return ctx;
}

export function useOptionalSettings() {
  return useContext(SettingsContext);
}
