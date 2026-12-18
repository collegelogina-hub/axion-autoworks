import React, { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight, CheckCircle2, Clock, Sparkles } from "lucide-react";
import { apiRequest } from "../../api/client";
import { useSettings } from "../../context/SettingsContext";
import type { RecommendationResponse } from "../../types";

export const AdvisorPage: React.FC = () => {
  const { settings, vehicleTypes } = useSettings();
  const [vehicleType, setVehicleType] = useState("car");
  const [desiredService, setDesiredService] = useState("");
  const [problemDescription, setProblemDescription] = useState("");
  const [lastServicedAt, setLastServicedAt] = useState("");
  const [mileageKm, setMileageKm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<RecommendationResponse | null>(null);

  const currency = settings?.currency_symbol || "₹";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest<RecommendationResponse>("/catalog/recommendations/", {
        method: "POST",
        skipAuth: true,
        body: JSON.stringify({
          vehicle_type: vehicleType,
          desired_service: desiredService,
          problem_description: problemDescription,
          last_serviced_at: lastServicedAt || null,
          mileage_km: mileageKm ? Number(mileageKm) : null,
        }),
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to compute recommendations.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-[#090A0D] text-[#F8FAFC]">
      <div className="border-b border-[#24272B] bg-[#101214] text-[#F4F1EA]">
        <div className="mx-auto max-w-[1360px] px-4 py-12 sm:px-6 lg:px-10">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-[#94A3B8]">
            <Sparkles className="h-3.5 w-3.5" />
            Smart Service Recommendation Engine
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold text-[#F4F1EA] sm:text-4xl">
            Find the Right Care for Your Vehicle
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#A3A7AC]">
            Tell us about your vehicle, symptoms, and service history to see matching packages from
            our live catalogue.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-[1360px] px-4 py-10 sm:px-6 lg:px-10">
        <div className="grid gap-8 lg:grid-cols-12">
          <form onSubmit={handleSubmit} className="editorial-card space-y-5 p-6 lg:col-span-5">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#CBD5E1]">
                1. What type of vehicle do you own?
              </label>
              <select
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value)}
                className="input-editorial mt-2 px-3.5 py-2.5 text-sm"
              >
                {vehicleTypes.map((vt) => (
                  <option key={vt.id} value={vt.slug}>
                    {vt.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#CBD5E1]">
                2. What service are you looking for?
              </label>
              <input
                type="text"
                value={desiredService}
                onChange={(e) => setDesiredService(e.target.value)}
                placeholder="e.g. AC servicing, deep wash, paint gloss, oil change"
                className="input-editorial mt-2 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#CBD5E1]">
                3. What problem are you experiencing?
              </label>
              <textarea
                rows={3}
                value={problemDescription}
                onChange={(e) => setProblemDescription(e.target.value)}
                placeholder="e.g. AC blowing warm air, squeaking brakes, swirl marks, dusty cabin..."
                className="input-editorial mt-2 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#CBD5E1]">
                  4. Last Serviced
                </label>
                <input
                  type="date"
                  value={lastServicedAt}
                  onChange={(e) => setLastServicedAt(e.target.value)}
                  className="input-editorial mt-2 px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-[#CBD5E1]">
                  5. Mileage (km)
                </label>
                <input
                  type="number"
                  min={0}
                  value={mileageKm}
                  onChange={(e) => setMileageKm(e.target.value)}
                  placeholder="e.g. 24000"
                  className="input-editorial font-mono-num mt-2 px-3 py-2.5 text-sm"
                />
              </div>
            </div>

            {error && <p className="text-xs text-rose-300">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full py-3 text-sm disabled:opacity-60"
            >
              {loading ? "Analyzing Catalogue..." : "Get Service Suggestions"}
            </button>
          </form>

          <div className="space-y-4 lg:col-span-7">
            {!result ? (
              <div className="editorial-card flex h-full min-h-[300px] flex-col items-center justify-center p-8 text-center">
                <Sparkles className="h-9 w-9 text-[#94A3B8]" />
                <h2 className="mt-4 font-display text-lg font-bold text-[#F8FAFC]">
                  Ready for Your Vehicle Inputs
                </h2>
                <p className="mt-2 max-w-md text-sm text-[#94A3B8]">
                  Submit symptoms or service intervals on the left to see compatible, enabled
                  services from our garage catalogue.
                </p>
              </div>
            ) : (
              <>
                <div className="flex items-start gap-3 rounded-md border border-amber-500/35 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-300">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <span>{result.disclaimer}</span>
                </div>

                {result.recommendations.map((rec, idx) => (
                  <article key={rec.service.id} className="editorial-card p-6">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                          Suggestion #{idx + 1} &bull; {rec.service.category_name}
                        </span>
                        <h3 className="mt-1 font-display text-xl font-bold text-[#F8FAFC]">
                          {rec.service.name}
                        </h3>
                      </div>
                      <div className="text-right">
                        <p className="font-mono-num text-xl font-bold text-[#F8FAFC]">
                          {rec.service.pricing_type === "STARTING_FROM"
                            ? `From ${currency}${Number(rec.service.base_price).toLocaleString()}`
                            : `${currency}${Number(rec.service.base_price).toLocaleString()}`}
                        </p>
                        <p className="font-mono-num mt-0.5 flex items-center justify-end gap-1 text-xs text-[#94A3B8]">
                          <Clock className="h-3 w-3" /> {rec.service.estimated_duration_minutes} min
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 space-y-1">
                      {rec.reasons.map((r, i) => (
                        <p key={i} className="flex items-center gap-2 text-xs text-[#166534]">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>{r}</span>
                        </p>
                      ))}
                    </div>

                    <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4">
                      <span className="text-xs text-[#94A3B8]">{rec.service.description}</span>
                      <Link
                        to={`/book?service=${rec.service.id}&vehicle_type=${vehicleType}`}
                        className="btn-primary ml-4 inline-flex shrink-0 items-center gap-1.5 px-4 py-2 text-xs"
                      >
                        Book This <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </article>
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
