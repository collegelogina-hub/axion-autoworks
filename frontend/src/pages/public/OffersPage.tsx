import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, Award, Check, CheckCircle2, Clock, Copy, Gift, Sparkles, Tag } from "lucide-react";
import { apiRequest } from "../../api/client";
import { SpringTabs } from "../../components/FramerUI";
import { PREMIUM_EASE } from "../../components/MotionPrimitives";
import { useAuth } from "../../context/AuthContext";
import { useSettings } from "../../context/SettingsContext";
import type { Offer, PublicOffersResponse } from "../../types";

export const OffersPage: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const { settings } = useSettings();
  const [data, setData] = useState<PublicOffersResponse | null>(null);
  const [tab, setTab] = useState<"available" | "qualified" | "redeemed" | "expired">("available");
  const [loading, setLoading] = useState(true);
  const [amcPlans, setAmcPlans] = useState<
    Array<{ id: number; name: string; price: string; duration_months: number; perks: string[]; badge?: string }>
  >([]);
  const [myMemberships, setMyMemberships] = useState<
    Array<{ id: number; plan_id: number; plan_name: string; price?: string; expires_at: string; status: string }>
  >([]);
  const [amcMsg, setAmcMsg] = useState("");
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const currency = settings?.currency_symbol || "₹";

  useEffect(() => {
    setLoading(true);
    apiRequest<PublicOffersResponse>("/offers/")
      .then((res) => {
        setData(res);
        if (res.qualified_offers.length > 0) {
          setTab("qualified");
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
    apiRequest<
      Array<{ id: number; name: string; price: string; duration_months: number; perks: string[]; badge?: string }>
    >("/amc-plans/")
      .then((plans) => {
        if (Array.isArray(plans)) setAmcPlans(plans);
      })
      .catch(() => {});
    if (isAuthenticated) {
      apiRequest<Array<{ id: number; plan_id: number; plan_name: string; expires_at: string; status: string }>>(
        "/customer/memberships/"
      )
        .then((m) => {
          if (Array.isArray(m)) setMyMemberships(m);
        })
        .catch(() => {});
    }
  }, [isAuthenticated]);

  const handleEnrollAmc = async (planId: number) => {
    if (!isAuthenticated) {
      setAmcMsg("Please sign in first to activate an Annual Care Pass.");
      return;
    }
    try {
      const m = await apiRequest<{
        id: number;
        plan_id: number;
        plan_name: string;
        price?: string;
        expires_at: string;
        status: string;
      }>(
        "/customer/memberships/subscribe/",
        { method: "POST", body: JSON.stringify({ plan_id: planId }) }
      );
      setMyMemberships((prev) => [m, ...prev]);
      setAmcMsg(
        m.status === "ACTIVE"
          ? `${m.plan_name} activated until ${m.expires_at}!`
          : `${m.plan_name} requested! Pay ${currency}${Number(m.price || 0).toLocaleString()} at the studio desk to activate.`
      );
    } catch (e) {
      setAmcMsg(e instanceof Error ? e.message : "Could not activate Care Pass.");
    }
  };

  const formatDiscount = (offer: Offer) =>
    offer.discount_type === "PERCENTAGE"
      ? `${Number(offer.discount_value)}% OFF`
      : `${currency}${Number(offer.discount_value).toLocaleString()} OFF`;

  return (
    <div className="bg-[#090A0D] text-[#F8FAFC]">
      <div className="border-b border-[#24272B] bg-[#101214] text-[#F4F1EA]">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-end justify-between gap-6 px-4 py-12 sm:px-6 lg:px-10">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-[#EF233C]">
              <Gift className="h-3.5 w-3.5" />
              Offers &amp; Studio Rewards
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold text-[#F4F1EA] sm:text-4xl">
              Promotions &amp; Personalized Rewards
            </h1>
            <p className="mt-2 text-sm text-[#A3A7AC]">
              All eligibility rules and discounts are validated live against your service history.
            </p>
          </div>
          {isAuthenticated ? (
            <Link
              to="/credits"
              className="inline-flex items-center gap-2 rounded-md border border-[#2F3338] bg-[#17191B] px-4 py-2.5 text-xs font-semibold text-[#F4F1EA] hover:border-slate-400 transition-colors"
            >
              <Award className="h-4 w-4 text-[#EF233C]" />
              View My Loyalty Credits
            </Link>
          ) : (
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-md border border-[#2F3338] px-4 py-2.5 text-xs font-semibold text-[#F4F1EA] hover:border-[#85898D]"
            >
              Sign in to view personalized rewards
            </Link>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-[1400px] px-4 py-10 sm:px-6 lg:px-10">
        {/* Annual Maintenance Care Pass (AMC) */}
        {amcPlans.length > 0 && (
          <div className="mb-8 rounded-2xl border border-white/10 bg-[#12141A] p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#EF233C]">
                  Annual Maintenance Contracts
                </p>
                <h2 className="mt-1 font-display text-xl font-bold text-white">
                  Axion Annual Care Pass
                </h2>
              </div>
              {amcMsg && <p className="text-xs font-semibold text-emerald-300">{amcMsg}</p>}
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {amcPlans.map((plan) => {
                const sub = myMemberships.find(
                  (m) => m.plan_id === plan.id && (m.status === "ACTIVE" || m.status === "PENDING_PAYMENT")
                );
                return (
                  <div
                    key={plan.id}
                    className="flex flex-col justify-between rounded-xl border border-white/10 bg-[#151820] p-5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display text-lg font-bold text-white">{plan.name}</h3>
                        {plan.badge && (
                          <span className="rounded-full bg-[#EF233C]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#FF4D63]">
                            {plan.badge}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 font-mono-num text-2xl font-extrabold text-white">
                        {currency}
                        {Number(plan.price).toLocaleString()}{" "}
                        <span className="text-xs font-normal text-[#94A3B8]">
                          / {plan.duration_months} months
                        </span>
                      </p>
                      <ul className="mt-3 space-y-1.5 text-xs text-[#CBD5E1]">
                        {plan.perks.map((perk) => (
                          <li key={perk} className="flex items-center gap-2">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                            <span>{perk}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="mt-4 pt-3 border-t border-white/10">
                      {sub?.status === "ACTIVE" ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                          <CheckCircle2 className="h-4 w-4" /> Active until {sub.expires_at}
                        </span>
                      ) : sub?.status === "PENDING_PAYMENT" ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                          <Clock className="h-4 w-4" /> Pending Studio Payment — Pay at garage to activate
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleEnrollAmc(plan.id)}
                          className="btn-primary w-full py-2 text-xs font-bold"
                        >
                          Request Care Pass
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Signature BOGO Spotlight Banner (Owner-customizable via settings.flagship_offer) */}
        {settings?.flagship_offer?.is_active !== false && (
          <div className="mb-8 relative overflow-hidden rounded-2xl border border-amber-400/45 bg-gradient-to-r from-[#EAB308] via-[#DC2626] to-[#11131A] p-6 shadow-[0_20px_50px_-24px_rgba(239,35,60,0.65)] sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-5">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-black/35 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-200">
                  <Sparkles className="h-3 w-3" />{" "}
                  {settings?.flagship_offer?.badge || "Flagship Studio Offer"}
                </span>
                <h2 className="mt-2.5 font-display text-2xl font-black leading-tight text-black sm:text-3xl">
                  {settings?.flagship_offer?.line1 || "BUY 1 SERVICE"}
                  <br />
                  {settings?.flagship_offer?.line2 || "GET 2ND SERVICE"}{" "}
                  <span className="text-white drop-shadow">
                    {settings?.flagship_offer?.highlight || "50% OFF"}
                  </span>
                </h2>
                <p className="mt-1.5 max-w-xl text-xs font-semibold text-black/80 sm:text-sm">
                  {settings?.flagship_offer?.subtitle ||
                    "Valid on Car & Bike Washing, Detailing, and Periodic Services."}
                </p>
              </div>
              <Link
                to={
                  settings?.flagship_offer?.cta_to && settings.flagship_offer.cta_to !== "/book"
                    ? settings.flagship_offer.cta_to
                    : data?.available_offers?.[0]
                    ? `/book?offer=${data.available_offers[0].id}`
                    : "/book"
                }
                className="rounded-xl bg-[#090A0D] px-6 py-3 text-xs font-bold text-white shadow-lg transition hover:bg-[#191C24]"
              >
                {settings?.flagship_offer?.cta_label || "Apply & Book Now"} &rarr;
              </Link>
            </div>
          </div>
        )}

        {data && data.qualified_offers.length > 0 && (
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-emerald-500/30 bg-emerald-500/12 p-5 text-emerald-100">
            <div className="flex items-start gap-3">
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />
              <div>
                <p className="font-display text-base font-bold">
                  {data.qualified_offers[0].message ||
                    `Congratulations! You unlocked ${data.qualified_offers[0].offer.title}.`}
                </p>
                <p className="mt-1 text-xs text-emerald-300">
                  Unlocked from booking {data.qualified_offers[0].source_booking_reference || "history"}
                  {data.qualified_offers[0].expires_at &&
                    ` • Valid until ${new Date(data.qualified_offers[0].expires_at).toLocaleDateString()}`}
                </p>
              </div>
            </div>
            <Link
              to={`/book?offer=${data.qualified_offers[0].offer.id}`}
              className="rounded-md bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Redeem Now
            </Link>
          </div>
        )}

        <SpringTabs
          layoutId="offers-filter-pill"
          activeId={tab}
          onChange={setTab}
          items={[
            { id: "available", label: "Available", badge: data?.available_offers.length || 0 },
            { id: "qualified", label: "Qualified For You", badge: data?.qualified_offers.length || 0 },
            { id: "redeemed", label: "Redeemed", badge: data?.redeemed_offers.length || 0 },
            { id: "expired", label: "Expired", badge: data?.expired_offers.length || 0 },
          ]}
        />

        {loading ? (
          <div className="mt-8 text-sm text-[#94A3B8]">Loading offers from server...</div>
        ) : !data ? (
          <div className="mt-8 text-sm text-rose-300">Unable to load offers.</div>
        ) : (
          <motion.div
            key={tab}
            initial={{ opacity: 0.75, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: PREMIUM_EASE }}
            className="mt-6 grid gap-6 md:grid-cols-2"
          >
            {tab === "available" &&
              (data.available_offers.length === 0 ? (
                <div className="editorial-card p-6 text-sm text-[#94A3B8]">
                  No active promotional campaigns right now.
                </div>
              ) : (
                data.available_offers.map((offer) => (
                  <article key={offer.id} className="editorial-card editorial-card-hover group flex flex-col overflow-hidden">
                    {offer.resolved_image_url && (
                      <div className="overflow-hidden bg-[#17191B]">
                        <img
                          src={offer.resolved_image_url}
                          alt={offer.title}
                          loading="lazy"
                          decoding="async"
                          className="photo-editorial aspect-[16/8] w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.035]"
                          onError={(e) => {
                            const img = e.currentTarget;
                            if (!img.dataset.fallback) {
                              img.dataset.fallback = "1";
                              img.src = "/images/hero-garage.jpg";
                            }
                          }}
                        />
                      </div>
                    )}
                    <div className="flex flex-1 flex-col p-6">
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded bg-[#EF233C]/12 px-2.5 py-1 text-xs font-bold text-[#FF6B7D]">
                          {formatDiscount(offer)}
                        </span>
                        <span className="text-[11px] font-medium uppercase tracking-wider text-[#85898D]">
                          {offer.offer_type.replaceAll("_", " ")}
                        </span>
                      </div>
                      <h2 className="mt-3 font-display text-xl font-bold text-[#F8FAFC]">
                        {offer.title}
                      </h2>
                      <p className="mt-2 text-sm text-[#94A3B8]">{offer.description}</p>

                      <div className="mt-4 space-y-1.5 rounded border border-white/10 bg-[#12141A] p-3 text-xs text-[#94A3B8]">
                        <p>
                          Minimum Bill:{" "}
                          <span className="font-mono-num font-semibold text-[#F8FAFC]">
                            {Number(offer.min_bill_amount) > 0
                              ? `${currency}${Number(offer.min_bill_amount)}`
                              : "No minimum"}
                          </span>
                        </p>
                        {offer.max_discount_amount && (
                          <p>
                            Max Discount Cap:{" "}
                            <span className="font-mono-num font-semibold text-[#F8FAFC]">
                              {currency}
                              {Number(offer.max_discount_amount)}
                            </span>
                          </p>
                        )}
                        <p className="flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-[#85898D]" />
                          Valid until {new Date(offer.end_at).toLocaleDateString()}
                        </p>
                        {offer.coupon_code && (
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <span className="font-mono-num rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[11px] font-bold text-[#F8FAFC]">
                              CODE: {offer.coupon_code}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(offer.coupon_code || "").catch(() => {});
                                setCopiedCode(offer.coupon_code || "");
                                setTimeout(() => setCopiedCode(null), 2000);
                              }}
                              className="inline-flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[11px] font-semibold text-[#CBD5E1] hover:border-slate-400/60 hover:text-white"
                            >
                              {copiedCode === offer.coupon_code ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-400" /> Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" /> Copy Code
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="mt-5 flex items-center justify-between pt-1">
                        <span className="inline-flex items-center gap-1 text-xs text-[#94A3B8]">
                          <Tag className="h-3.5 w-3.5 text-[#EF233C]" />
                          Auto-validated at checkout
                        </span>
                        <Link
                          to={`/book?offer=${offer.id}`}
                          className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                        >
                          Book with Offer <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>
                  </article>
                ))
              ))}

            {tab === "qualified" &&
              (data.qualified_offers.length === 0 ? (
                <div className="editorial-card p-6 text-sm text-[#94A3B8]">
                  {isAuthenticated
                    ? "No locked/unlocked personal milestone rewards right now. Complete qualifying services to unlock exclusive follow-up rewards."
                    : "Sign in to check if you unlocked any milestone or returning-customer rewards."}
                </div>
              ) : (
                data.qualified_offers.map((q) => (
                  <article
                    key={q.id}
                    className="editorial-card flex flex-col justify-between border-emerald-700/30 p-6"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="rounded bg-[#ECFDF5] px-2.5 py-1 text-xs font-bold text-[#166534]">
                          {formatDiscount(q.offer)}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#166534]">
                          <CheckCircle2 className="h-4 w-4" /> Qualified
                        </span>
                      </div>
                      <h2 className="mt-3 font-display text-xl font-bold text-[#F8FAFC]">
                        {q.offer.title}
                      </h2>
                      <p className="mt-2 text-sm text-[#94A3B8]">{q.message || q.offer.description}</p>
                      <p className="mt-3 text-xs text-[#85898D]">
                        Source: {q.source_booking_reference || "Service milestone"} &bull;{" "}
                        {q.expires_at
                          ? `Expires ${new Date(q.expires_at).toLocaleDateString()}`
                          : "Valid for next eligible booking"}
                      </p>
                    </div>
                    <Link
                      to={`/book?offer=${q.offer.id}`}
                      className="btn-primary mt-5 block py-2.5 text-center text-xs"
                    >
                      Apply to Next Booking
                    </Link>
                  </article>
                ))
              ))}

            {tab === "redeemed" &&
              (data.redeemed_offers.length === 0 ? (
                <div className="editorial-card p-6 text-sm text-[#94A3B8]">
                  No redeemed offers recorded yet.
                </div>
              ) : (
                data.redeemed_offers.map((r) => (
                  <div key={r.id} className="editorial-card p-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-base font-bold text-[#F8FAFC]">
                        {r.offer.title}
                      </span>
                      <span className="font-mono-num text-xs font-semibold text-[#166534]">
                        {r.offer.discount_type === "PERCENTAGE"
                          ? `${r.offer.discount_value}% OFF`
                          : `${currency}${Number(r.offer.discount_value).toLocaleString()} OFF`}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#94A3B8]">
                      {r.source_booking_reference ? `Booking ${r.source_booking_reference} • ` : ""}
                      Used {r.times_used}x &bull;{" "}
                      {r.redeemed_at ? new Date(r.redeemed_at).toLocaleString() : "Redeemed"}
                    </p>
                  </div>
                ))
              ))}

            {tab === "expired" &&
              (data.expired_offers.length === 0 ? (
                <div className="editorial-card p-6 text-sm text-[#94A3B8]">
                  No expired promotional offers.
                </div>
              ) : (
                data.expired_offers.map((offer) => (
                  <div key={offer.id} className="editorial-card p-5 opacity-70">
                    <div className="flex items-center justify-between">
                      <span className="font-display text-base font-bold text-[#F8FAFC]">
                        {offer.title}
                      </span>
                      <span className="rounded bg-[#EDEAE2] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#94A3B8]">
                        Expired
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#94A3B8]">
                      Ended on {new Date(offer.end_at).toLocaleDateString()}
                    </p>
                  </div>
                ))
              ))}
          </motion.div>
        )}
      </div>
    </div>
  );
};
