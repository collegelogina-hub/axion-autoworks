import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest, clearTokens, getAccessToken, getRefreshToken, setTokens } from "../api/client";
import type { User } from "../types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  isAuthenticated: boolean;
  isGarageStaff: boolean;
  isOwner: boolean;
  login: (identifier: string, password: string) => Promise<User>;
  loginWithOtp: (
    phone: string,
    code: string,
    name?: string,
    referralCode?: string,
    otpToken?: string
  ) => Promise<User>;
  register: (payload: {
    first_name: string;
    last_name?: string;
    email: string;
    phone: string;
    password: string;
    referral_code?: string;
  }) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await apiRequest<User>("/auth/me/");
      setUser(me);
    } catch {
      clearTokens();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (
        event.key === null ||
        event.key === "axion_access_token" ||
        event.key === "axion_refresh_token"
      ) {
        if (!getAccessToken()) {
          clearTokens();
          setUser(null);
        } else {
          refreshUser();
        }
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [refreshUser]);

  const login = async (identifier: string, password: string) => {
    const res = await apiRequest<{ user: User; access: string; refresh: string }>("/auth/login/", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ identifier, password }),
    });
    setTokens(res.access, res.refresh);
    setUser(res.user);
    return res.user;
  };

  const loginWithOtp = async (
    phone: string,
    code: string,
    name?: string,
    referralCode?: string,
    otpToken?: string
  ) => {
    const res = await apiRequest<{ user: User; access: string; refresh: string }>("/auth/otp/verify/", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ phone, code, name, referral_code: referralCode, otp_token: otpToken }),
    });
    setTokens(res.access, res.refresh);
    setUser(res.user);
    return res.user;
  };

  const register = async (payload: {
    first_name: string;
    last_name?: string;
    email: string;
    phone: string;
    password: string;
    referral_code?: string;
  }) => {
    const res = await apiRequest<{ user: User; access: string; refresh: string }>("/auth/register/", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify(payload),
    });
    setTokens(res.access, res.refresh);
    setUser(res.user);
    return res.user;
  };

  const logout = async () => {
    const refresh = getRefreshToken();
    const access = getAccessToken();
    clearTokens();
    setUser(null);
    try {
      if (access) {
        await apiRequest("/auth/logout/", {
          method: "POST",
          body: JSON.stringify({ refresh }),
        });
      }
    } catch {
      // Ignore logout network failures
    }
  };

  const isGarageStaff = Boolean(
    user && (user.role === "OWNER" || user.role === "MANAGER" || user.role === "TECHNICIAN")
  );
  const isOwner = Boolean(user && user.role === "OWNER");

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        isGarageStaff,
        isOwner,
        login,
        loginWithOtp,
        register,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
