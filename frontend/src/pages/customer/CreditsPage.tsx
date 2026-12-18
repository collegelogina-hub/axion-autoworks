import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Award, Check, Clock, Copy, Share2, ShieldCheck } from "lucide-react";
import { apiRequest } from "../../api/client";
import { AnimatedNumber } from "../../components/MotionPrimitives";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/SettingsContext";
import type { CustomerWalletResponse } from "../../types";

export const CreditsPage: React.FC = () => {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const { settings } = useSettings();
  const [data, setData] = useState<CustomerWalletResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);

  const currency = settings?.currency_symbol || "₹";

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    setLoading(true);
    apiRequest<CustomerWalletResponse>("/customer/credits/")
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load wallet."))
      .finally(() => setLoading(false));
  }, [authLoading, isAuthenticated]);

  if (!authLoading && !isAuthenticated) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-[#090A0D] text-[#F8FAFC]">
        <div className="mx-auto max-w-2xl px-4 pt-6 pb-12 sm:px-6 lg:py-10">
          <div className="flex items-center justify-between pb-5">
            <Link
              to="/"
              aria-label="Back to home"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-[#141720] text-white hover:border-slate-400"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <h1 className="font-display text-lg font-bold text-white">Loyalty Credits</h1>
            <Link to="/book" className="text-xs font-semibold text-[#EF233C] hover:underline">
              Book Now &rarr;
            </Link>
          </div>

          <div className="axion-dark-surface relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#171A24] via-[#12141B] to-[#0C0E13] p-6 shadow-[0_20px_50px_-24px_rgba(251,191,36,0.3)]">
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-amber-300/70 bg-gradient-to-br from-amber-300 via-amber-400 to-amber-600 font-display text-2xl font-black text-[#1E1403]">
                A
              </div>
              <div>
                <p className="font-display text-xl font-bold text-white">Earn Coins on Every Service</p>
                <p className="mt-1 text-xs text-[#CBD5E1]">
                  Sign in to view your coin balance, referral link, and instant booking discounts.
                </p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link to="/login" state={{ from: "/credits" }} className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs">
                Sign In to Check Balance <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                to="/offers"
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/20"
              >
                Explore Active Offers
              </Link>
            </div>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-[#141720] p-4">
              <Award className="h-5 w-5 text-amber-400" />
              <p className="mt-2 font-display text-sm font-bold text-white">Service Rewards</p>
              <p className="mt-1 text-xs text-[#94A3B8]">
                Automatic loyalty coins credited after every completed workshop job.
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#141720] p-4">
              <Share2 className="h-5 w-5 text-emerald-400" />
              <p className="mt-2 font-display text-sm font-bold text-white">Refer &amp; Earn</p>
              <p className="mt-1 text-xs text-[#94A3B8]">
                Share your referral link with friends to unlock bonus wallet credits for both.
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-[#141720] p-4">
              <ShieldCheck className="h-5 w-5 text-sky-400" />
              <p className="mt-2 font-display text-sm font-bold text-white">Instant Redeem</p>
              <p className="mt-1 text-xs text-[#94A3B8]">
                Apply your credits directly on your next service booking checkout.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-8">
        <div className="h-9 w-40 animate-pulse rounded-xl bg-white/10" />
        <div className="h-40 animate-pulse rounded-2xl border border-white/10 bg-[#141720]" />
        <div className="h-24 animate-pulse rounded-2xl border border-white/10 bg-[#141720]" />
        <div className="h-48 animate-pulse rounded-2xl border border-white/10 bg-[#141720]" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-sm text-rose-300">
        {error || "Unable to load credits."}
      </div>
    );
  }

  const { wallet, expiring_within_30_days, config, transactions } = data;
  const referralCode = (data as CustomerWalletResponse & { referral_code?: string }).referral_code || "";
  const shareUrl = typeof window !== "undefined" && referralCode ? `${window.location.origin}/login?ref=${referralCode}` : "";
  const avail = Number(wallet.available_balance);
  const monetaryWorth = avail * Number(config.credit_monetary_value);
  const shownTx = showAll ? transactions : transactions.slice(0, 5);

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#090A0D] text-[#F8FAFC]">
      <div className="mx-auto max-w-2xl px-4 pt-4 pb-10 sm:px-6 lg:py-8">
        {/* Compact App Header */}
        <div className="flex items-center justify-between pb-5">
          <Link
            to="/"
            aria-label="Back to home"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-[#141720] text-white hover:border-slate-400"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <h1 className="font-display text-lg font-bold text-white">My Wallet</h1>
          <Link
            to="/book"
            className="text-xs font-semibold text-[#EF233C] hover:underline"
          >
            Redeem &rarr;
          </Link>
        </div>

        {/* Hero Wallet Balance Card with Gold Coin Emblem */}
        <div className="axion-dark-surface relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#171A24] via-[#12141B] to-[#0C0E13] p-6 shadow-[0_20px_50px_-24px_rgba(251,191,36,0.3)]">
          <div className="flex flex-wrap items-center justify-between gap-5">
            <div className="flex items-center gap-4">
              <div className="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-full border-2 border-amber-300/70 bg-gradient-to-br from-amber-300 via-amber-400 to-amber-600 font-display text-3xl font-black text-[#1E1403] shadow-[0_0_32px_-4px_rgba(251,191,36,0.75)]">
                A
              </div>
              <div>
                <p className="font-mono-num text-4xl font-extrabold text-white">
                  <AnimatedNumber value={avail} />
                </p>
                <p className="text-xs font-medium text-[#CBD5E1]">Available Credits</p>
                <span className="mt-2 inline-block rounded-full border border-amber-400/35 bg-amber-400/15 px-3 py-0.5 font-mono-num text-xs font-bold text-amber-300">
                  = {currency}
                  {monetaryWorth.toLocaleString()} Value
                </span>
                {Number(wallet?.reserved_balance || 0) > 0 && (
                  <p className="mt-1.5 text-[11px] font-medium text-amber-300">
                    Pending Welcome Bonus: {currency}
                    {Number(wallet?.reserved_balance || 0).toLocaleString()} (unlocks after 1st paid service)
                  </p>
                )}
              </div>
            </div>

            <Link
              to="/book"
              className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold"
            >
              Redeem on Booking
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <p className="mt-4 border-t border-white/10 pt-3 text-[11px] text-[#94A3B8]">
            Earn {config.credits_per_unit} credits per {currency}
            {config.spend_unit_amount} paid &bull; Redeem up to {config.max_redemption_percent}% per
            booking
          </p>
        </div>

        {/* Refer & Earn Card */}
        {referralCode && (
          <div className="axion-dark-surface mt-5 rounded-2xl border border-[#EF233C]/35 bg-gradient-to-r from-[#171A24] to-[#12141B] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#EF233C]">
                  Refer a Friend &bull; Earn {currency}200 Each
                </p>
                <p className="mt-1 text-xs text-[#CBD5E1]">
                  Share code <span className="font-mono-num font-bold text-white">{referralCode}</span> — both you and your friend get {currency}200 credits after their first paid service.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (shareUrl && navigator.clipboard) {
                      navigator.clipboard.writeText(shareUrl).catch(() => {});
                      setCopiedRef(true);
                      setTimeout(() => setCopiedRef(false), 2000);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#090A0D] px-3 py-1.5 text-xs font-semibold text-white hover:border-slate-400"
                >
                  {copiedRef ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedRef ? "Copied" : "Copy Link"}
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(`Book your car/bike service at ${settings?.garage_name || "Axion Autoworks"} using my referral code ${referralCode} and get ${currency}200 bonus credits! ${shareUrl}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <Share2 className="h-3.5 w-3.5" /> WhatsApp
                </a>
              </div>
            </div>
          </div>
        )}

        {/* Credit Summary 3-Column Strip */}
        <div className="mt-5">
          <h2 className="mb-2.5 font-display text-sm font-bold text-white">Credit Summary</h2>
          <div className="grid grid-cols-3 gap-2.5 rounded-2xl border border-white/10 bg-[#141720] p-4 text-center">
            <div>
              <p className="font-mono-num text-xl font-bold text-white">
                <AnimatedNumber value={Number(wallet.lifetime_earned)} />
              </p>
              <p className="mt-0.5 text-[11px] text-[#94A3B8]">Earned</p>
            </div>
            <div className="border-x border-white/10">
              <p className="font-mono-num text-xl font-bold text-white">
                <AnimatedNumber value={Number(wallet.lifetime_redeemed)} />
              </p>
              <p className="mt-0.5 text-[11px] text-[#94A3B8]">Redeemed</p>
            </div>
            <div>
              <p className="font-mono-num text-xl font-bold text-amber-300">
                <AnimatedNumber value={Number(expiring_within_30_days)} />
              </p>
              <p className="mt-0.5 text-[11px] text-[#94A3B8]">Expiring</p>
            </div>
          </div>
        </div>

        {/* Recent Transactions */}
        <div className="mt-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 font-display text-sm font-bold text-white">
              <Award className="h-4 w-4 text-amber-400" />
              Recent Transactions
            </h2>
            {transactions.length > 5 && (
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="text-xs font-semibold text-[#EF233C] hover:underline"
              >
                {showAll ? "Show Less" : "View All →"}
              </button>
            )}
          </div>

          {transactions.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#141720] p-6 text-center text-xs text-[#94A3B8]">
              No credit transactions yet. Complete &amp; pay for a service to earn credits.
            </div>
          ) : (
            <div className="space-y-2.5">
              {shownTx.map((tx) => {
                const isDebitType = tx.transaction_type === "REDEEMED" || tx.transaction_type === "EXPIRED";
                const rawAmt = Number(tx.amount);
                const isPositive = !isDebitType && rawAmt >= 0;
                const displayAmt = isDebitType ? `-${Math.abs(rawAmt).toFixed(2)}` : `${isPositive ? "+" : ""}${tx.amount}`;
                return (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#141720] px-4 py-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-amber-400/50 bg-gradient-to-br from-amber-300 to-amber-500 font-display text-xs font-black text-[#1E1403]">
                        A
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-white">
                          {tx.description || tx.transaction_type}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
                          <Clock className="h-3 w-3" />
                          {new Date(tx.created_at).toLocaleDateString()}
                          {tx.booking_reference && ` • #${tx.booking_reference}`}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-mono-num shrink-0 text-sm font-extrabold ${
                        isPositive ? "text-emerald-400" : "text-rose-400"
                      }`}
                    >
                      {displayAmt}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <p className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-[#64748B]">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Verified Studio Credits Ledger
          </p>
        </div>
      </div>
    </div>
  );
};
