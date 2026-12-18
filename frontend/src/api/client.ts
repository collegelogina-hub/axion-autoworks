const API_BASE = import.meta.env.VITE_API_BASE || "/api/v1";

const ACCESS_KEY = "axion_access_token";
const REFRESH_KEY = "axion_refresh_token";

export function getAccessToken(): string | null {
  return sessionStorage.getItem(ACCESS_KEY) || localStorage.getItem(ACCESS_KEY);
}

export function getRefreshToken(): string | null {
  return sessionStorage.getItem(REFRESH_KEY) || localStorage.getItem(REFRESH_KEY);
}

export function setTokens(access: string, refresh: string) {
  localStorage.setItem(ACCESS_KEY, access);
  localStorage.setItem(REFRESH_KEY, refresh);
}

export function clearTokens() {
  sessionStorage.removeItem(ACCESS_KEY);
  sessionStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(message: string, status: number, data: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function tryRefreshToken(): Promise<string | null> {
  const refresh = getRefreshToken();
  if (!refresh) return null;
  try {
    const res = await fetch(`${API_BASE}/auth/refresh/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh }),
    });
    if (!res.ok) {
      clearTokens();
      return null;
    }
    const data = await res.json();
    if (data.access) {
      setTokens(data.access, data.refresh || refresh);
      return data.access;
    }
    return null;
  } catch {
    return null;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean; retryOn401?: boolean } = {}
): Promise<T> {
  const { skipAuth = false, retryOn401 = true, headers = {}, ...rest } = options;
  const isFormData = rest.body instanceof FormData;
  const reqHeaders: Record<string, string> = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(headers as Record<string, string>),
  };

  if (!skipAuth) {
    const token = getAccessToken();
    if (token) {
      reqHeaders.Authorization = `Bearer ${token}`;
    }
  }
  const localBks = localStorage.getItem("axion_local_bks");
  if (localBks && localBks.length < 2400) {
    reqHeaders["X-Axion-Bks"] = localBks;
  } else if (localBks) {
    localStorage.removeItem("axion_local_bks");
  }
  const localUsers = localStorage.getItem("axion_local_users");
  if (localUsers && localUsers.length < 2400) {
    reqHeaders["X-Axion-Users"] = localUsers;
  } else if (localUsers) {
    localStorage.removeItem("axion_local_users");
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: reqHeaders,
  });

  if (response.status === 494 && retryOn401) {
    localStorage.removeItem("axion_local_bks");
    localStorage.removeItem("axion_local_users");
    document.cookie = "axion_bks=; Path=/; Max-Age=0; SameSite=Lax";
    document.cookie = "axion_users=; Path=/; Max-Age=0; SameSite=Lax";
    return apiRequest<T>(path, { ...options, retryOn401: false });
  }

  const syncedBks = response.headers.get("x-axion-bks");
  if (syncedBks && syncedBks.length < 2400) {
    localStorage.setItem("axion_local_bks", syncedBks);
  } else if (syncedBks === "") {
    localStorage.removeItem("axion_local_bks");
  }
  const syncedUsers = response.headers.get("x-axion-users");
  if (syncedUsers && syncedUsers.length < 2400) {
    localStorage.setItem("axion_local_users", syncedUsers);
  } else if (syncedUsers === "") {
    localStorage.removeItem("axion_local_users");
  }

  if (response.status === 401 && !skipAuth && retryOn401) {
    const newAccess = await tryRefreshToken();
    if (newAccess) {
      return apiRequest<T>(path, { ...options, retryOn401: false });
    }
  }

  const text = await response.text();
  let parsed: unknown = null;
  let isJson = false;
  if (text) {
    try {
      parsed = JSON.parse(text);
      isJson = true;
    } catch {
      parsed = { detail: text };
    }
  }

  if (!response.ok) {
    const obj = parsed as Record<string, unknown> | null;
    let message = "Request failed";
    if (obj?.detail && typeof obj.detail === "string") {
      message = obj.detail;
    } else if (obj && typeof obj === "object") {
      const firstKey = Object.keys(obj)[0];
      const val = obj[firstKey];
      if (Array.isArray(val) && val.length > 0) {
        message = `${firstKey}: ${String(val[0])}`;
      } else if (typeof val === "string") {
        message = val;
      }
    }
    if (
      (response.status >= 500 && !isJson) ||
      message.includes("FUNCTION_INVOCATION_FAILED") ||
      message.trim().startsWith("<")
    ) {
      message = "Server is temporarily unavailable. Please try again in a few seconds.";
    }
    throw new ApiError(message, response.status, parsed);
  }

  return parsed as T;
}

export function buildWsUrl(path: string): string {
  const configured = import.meta.env.VITE_WS_BASE;
  if (configured) {
    return `${configured.replace(/\/$/, "")}${path}`;
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}${path}`;
}

export async function downloadInvoicePdf(
  bookingReference: string,
  verificationContact?: string
): Promise<void> {
  const token = getAccessToken();
  const cleanRef = bookingReference.trim().replace(/^#/, "");
  const query = verificationContact?.trim()
    ? `?contact=${encodeURIComponent(verificationContact.trim())}`
    : "";
  const localBks = localStorage.getItem("axion_local_bks");
  const pdfHeaders: Record<string, string> = {};
  if (token) pdfHeaders.Authorization = `Bearer ${token}`;
  if (localBks) pdfHeaders["X-Axion-Bks"] = localBks;
  const res = await fetch(
    `${API_BASE}/customer/invoices/${encodeURIComponent(cleanRef)}/pdf/${query}`,
    {
      headers: pdfHeaders,
    }
  );
  if (!res.ok) {
    throw new Error("Could not download PDF invoice.");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Invoice-${cleanRef}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
