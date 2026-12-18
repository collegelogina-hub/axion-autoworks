import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck, Smartphone, UserPlus } from "lucide-react";
import { apiRequest } from "../../api/client";
import { AxionLogo, AxionMark } from "../../components/AxionLogo";
import { SpringTabs } from "../../components/FramerUI";
import { useAuth } from "../../context/AuthContext";

export const LoginPage: React.FC = () => {
  const { user, isGarageStaff, login, loginWithOtp, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectFrom = (location.state as { from?: string } | null)?.from;

  const [mode, setMode] = useState<"login" | "register" | "forgot" | "otp">("login");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [otpPhone, setOtpPhone] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpToken, setOtpToken] = useState("");
  const [otpDevHint, setOtpDevHint] = useState("");
  const [referralCode, setReferralCode] = useState(() => {
    const p = new URLSearchParams(location.search);
    return p.get("ref") || "";
  });
  const [verifyContact, setVerifyContact] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [issuedCodeHint, setIssuedCodeHint] = useState("");
  const [resetStep, setResetStep] = useState<"verify" | "confirm">("verify");
  const [successNotice, setSuccessNotice] = useState("");

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (user) {
      navigate(redirectFrom || (isGarageStaff ? "/owner" : "/dashboard"), { replace: true });
    }
  }, [user, isGarageStaff, navigate, redirectFrom]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const user = await login(identifier, password);
      const isStaff =
        user.role === "OWNER" || user.role === "MANAGER" || user.role === "TECHNICIAN";
      if (redirectFrom) {
        navigate(redirectFrom, { replace: true });
      } else {
        navigate(isStaff ? "/owner" : "/dashboard", { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid credentials.");
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      await register({
        first_name: firstName,
        last_name: lastName,
        email,
        phone,
        password,
        referral_code: referralCode.trim() || undefined,
      });
      navigate(redirectFrom || "/dashboard", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleForgotVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccessNotice("");
    try {
      const res = await apiRequest<{ detail: string; reset_code?: string }>("/auth/forgot-password/", {
        method: "POST",
        skipAuth: true,
        body: JSON.stringify({
          identifier: identifier.trim(),
          verify_contact: verifyContact.trim(),
        }),
      });
      if (res.reset_code) setIssuedCodeHint(res.reset_code);
      setSuccessNotice(res.detail || "Verification matched. Enter your new password.");
      setResetStep("confirm");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify account.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await apiRequest<{ detail: string }>("/auth/reset-password/", {
        method: "POST",
        skipAuth: true,
        body: JSON.stringify({
          identifier: identifier.trim(),
          code: resetCode.trim(),
          new_password: password,
        }),
      });
      setSuccessNotice(res.detail || "Password updated. You can now sign in.");
      setMode("login");
      setPassword("");
      setResetCode("");
      setIssuedCodeHint("");
      setResetStep("verify");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reset password.");
    } finally {
      setLoading(false);
    }
  };

  const handleOtpRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    setSuccessNotice("");
    try {
      const res = await apiRequest<{ detail: string; dev_otp?: string; otp_token?: string }>(
        "/auth/otp/request/",
        {
          method: "POST",
          skipAuth: true,
          body: JSON.stringify({ phone: otpPhone.trim() }),
        }
      );
      setOtpSent(true);
      if (res.otp_token) setOtpToken(res.otp_token);
      if (res.dev_otp) setOtpDevHint(res.dev_otp);
      setSuccessNotice(res.detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send OTP.");
    } finally {
      setLoading(false);
    }
  };

  const handleOtpVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const loggedIn = await loginWithOtp(
        otpPhone.trim(),
        otpCode.trim(),
        firstName.trim() || undefined,
        referralCode.trim() || undefined,
        otpToken || undefined
      );
      const isStaff =
        loggedIn.role === "OWNER" || loggedIn.role === "MANAGER" || loggedIn.role === "TECHNICIAN";
      navigate(redirectFrom || (isStaff ? "/owner" : "/dashboard"), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "OTP verification failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-[#090A0D] text-[#F8FAFC]">
      <div className="mx-auto grid min-h-[78vh] max-w-[1200px] items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:px-10">
        {/* Left Workshop Story Panel */}
        <div className="hidden lg:block lg:col-span-6">
          <div className="overflow-hidden rounded-lg border border-white/10 bg-[#101214]">
            <img
              src="/images/hero-studio-car.jpg"
              alt="Axion Autoworks finishing studio"
              decoding="async"
              className="photo-editorial aspect-[4/3] w-full object-cover"
            />
            <div className="p-6 text-[#F4F1EA]">
              <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#EF233C]">
                <AxionMark variant="dark" className="h-4 w-auto" />
                <span>Customer &amp; Staff Portal</span>
              </p>
              <h2 className="mt-2 font-display text-2xl font-bold">
                Vehicles, Service History &amp; Loyalty Credits in One Place.
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#A3A7AC]">
                Access confirmed bay appointments, download PDF GST invoices, manage saved garage
                vehicles, or sign in to the Workshop Desk Console.
              </p>
            </div>
          </div>
        </div>

        {/* Right Editorial Sign-In / Registration Card */}
        <div className="mx-auto w-full max-w-md lg:col-span-6">
          <div className="editorial-card p-6 sm:p-8">
            <AxionLogo variant="dark" size="md" className="mb-6" />
            <SpringTabs
              layoutId="auth-mode-pill"
              activeId={mode === "forgot" ? "login" : mode}
              onChange={(next) => {
                setMode(next);
                setError("");
                setSuccessNotice("");
              }}
              className="w-full justify-stretch [&>button]:flex-1 [&>button]:justify-center"
              items={[
                { id: "login", label: "Sign In" },
                { id: "otp", label: "Phone OTP" },
                { id: "register", label: "Create Account" },
              ]}
            />

            <h1 className="mt-6 font-display text-2xl font-bold text-[#F8FAFC]">
              {mode === "login"
                ? "Welcome Back"
                : mode === "otp"
                ? "Mobile OTP Sign In"
                : mode === "forgot"
                ? "Reset Customer Password"
                : "Customer Registration"}
            </h1>
            <p className="mt-1 text-xs text-[#94A3B8]">
              {mode === "login"
                ? "Sign in with your customer or garage staff credentials."
                : mode === "otp"
                ? "Quick sign in or instant customer registration with your mobile number."
                : mode === "forgot"
                ? "Verify your registered email and phone to set a new password."
                : "Save vehicles, track live bays, and access invoices anytime."}
            </p>

            {successNotice && (
              <div className="mt-4 rounded-lg border border-emerald-500/40 bg-emerald-500/15 p-3 text-xs font-medium text-emerald-200">
                {successNotice}
              </div>
            )}

            {error && (
              <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/15 p-3 text-xs font-medium text-rose-200">
                {error}
              </div>
            )}

            {mode === "login" ? (
              <form onSubmit={handleLogin} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#CBD5E1]">
                    Email, Phone, or Username
                  </label>
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="you@example.com or 98XXXXXXXX"
                    className="input-editorial mt-1.5 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#CBD5E1]">Password</label>
                  <div className="relative mt-1.5">
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="input-editorial pr-10 pl-3.5 py-2.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute top-1/2 right-3 -translate-y-1/2 text-[#94A3B8] hover:text-white"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("forgot");
                      setResetStep("verify");
                      setError("");
                      setSuccessNotice("");
                    }}
                    className="text-xs font-semibold text-[#94A3B8] hover:text-[#EF233C]"
                  >
                    Forgot Password?
                  </button>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="btn-primary inline-flex w-full items-center justify-center gap-2 py-3 text-sm disabled:opacity-50"
                >
                  <Lock className="h-4 w-4" />
                  {loading ? "Authenticating..." : "Sign In"}
                </button>
              </form>
            ) : mode === "forgot" ? (
              resetStep === "verify" ? (
                <form onSubmit={handleForgotVerify} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#CBD5E1]">
                      Registered Email or Phone *
                    </label>
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="you@example.com or 98XXXXXXXX"
                      className="input-editorial mt-1.5 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#CBD5E1]">
                      Verify Matching Phone (or Email) *
                    </label>
                    <input
                      type="text"
                      required
                      value={verifyContact}
                      onChange={(e) => setVerifyContact(e.target.value)}
                      placeholder="Enter your registered phone or email"
                      className="input-editorial mt-1.5 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="btn-primary inline-flex w-full items-center justify-center gap-2 py-3 text-sm disabled:opacity-50"
                  >
                    <KeyRound className="h-4 w-4" />
                    {loading ? "Verifying..." : "Verify & Get Reset Code"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("login");
                      setError("");
                    }}
                    className="w-full text-center text-xs text-[#94A3B8] hover:text-white"
                  >
                    Back to Sign In
                  </button>
                </form>
              ) : (
                <form onSubmit={handleResetConfirm} className="mt-5 space-y-4">
                  {issuedCodeHint && (
                    <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
                      Your 6-digit reset code:{" "}
                      <span className="font-mono-num font-bold text-white">{issuedCodeHint}</span>
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-semibold text-[#CBD5E1]">
                      6-Digit Reset Code *
                    </label>
                    <input
                      type="text"
                      required
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value)}
                      placeholder="123456"
                      className="input-editorial font-mono-num mt-1.5 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#CBD5E1]">
                      New Password (min 8 chars) *
                    </label>
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="input-editorial mt-1.5 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="btn-primary inline-flex w-full items-center justify-center gap-2 py-3 text-sm disabled:opacity-50"
                  >
                    <KeyRound className="h-4 w-4" />
                    {loading ? "Updating..." : "Set New Password"}
                  </button>
                </form>
              )
            ) : mode === "otp" ? (
              !otpSent ? (
                <form onSubmit={handleOtpRequest} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#CBD5E1]">
                      10-Digit Mobile Number *
                    </label>
                    <input
                      type="tel"
                      required
                      minLength={10}
                      value={otpPhone}
                      onChange={(e) => setOtpPhone(e.target.value)}
                      placeholder="98XXXXXXXX"
                      className="input-editorial font-mono-num mt-1.5 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="btn-primary inline-flex w-full items-center justify-center gap-2 py-3 text-sm disabled:opacity-50"
                  >
                    <Smartphone className="h-4 w-4" />
                    {loading ? "Sending OTP..." : "Send 6-Digit OTP"}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleOtpVerify} className="mt-5 space-y-4">
                  {otpDevHint && (
                    <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
                      OTP Code: <span className="font-mono-num font-bold text-white">{otpDevHint}</span>
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-semibold text-[#CBD5E1]">
                      6-Digit OTP *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="123456"
                      className="input-editorial font-mono-num mt-1.5 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="btn-primary inline-flex w-full items-center justify-center gap-2 py-3 text-sm disabled:opacity-50"
                  >
                    <Smartphone className="h-4 w-4" />
                    {loading ? "Verifying..." : "Verify & Sign In"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOtpSent(false);
                      setOtpCode("");
                      setOtpDevHint("");
                    }}
                    className="w-full text-center text-xs text-[#94A3B8] hover:text-white"
                  >
                    Change Mobile Number
                  </button>
                </form>
              )
            ) : (
              <form onSubmit={handleRegister} className="mt-5 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#CBD5E1]">
                      First Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="input-editorial mt-1.5 px-3 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#CBD5E1]">Last Name</label>
                    <input
                      type="text"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className="input-editorial mt-1.5 px-3 py-2.5 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#CBD5E1]">Email *</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="input-editorial mt-1.5 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#CBD5E1]">Phone *</label>
                  <input
                    type="tel"
                    required
                    minLength={10}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="input-editorial mt-1.5 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#CBD5E1]">
                    Referral Code (Optional)
                  </label>
                  <input
                    type="text"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                    placeholder="e.g. AXN0001"
                    className="input-editorial font-mono-num mt-1.5 px-3.5 py-2.5 text-sm uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#CBD5E1]">
                    Password (min 8 chars) *
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="input-editorial pr-10 pl-3.5 py-2.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute top-1/2 right-3 -translate-y-1/2 text-[#94A3B8] hover:text-white"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="btn-primary inline-flex w-full items-center justify-center gap-2 py-3 text-sm disabled:opacity-50"
                >
                  <UserPlus className="h-4 w-4" />
                  {loading ? "Creating Account..." : "Create Account"}
                </button>
              </form>
            )}

            <div className="mt-6 flex items-center gap-2 border-t border-white/10 pt-4 text-[11px] text-[#94A3B8]">
              <ShieldCheck className="h-4 w-4 text-[#EF233C]" />
              <span>
                Sign in to manage your vehicles, upcoming bay slots, invoices, and credits.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
