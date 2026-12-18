import re
from dataclasses import dataclass
from datetime import date
from typing import Protocol
from django.utils import timezone
from apps.catalog.models import Service


DISCLAIMER_TEXT = (
    "These recommendations are informational suggestions matched against our service "
    "catalogue. They do not constitute a mechanical diagnosis; a technician will perform "
    "a physical inspection before work begins."
)


@dataclass
class RecommendationInput:
    vehicle_type_slug: str = ""
    desired_service: str = ""
    problem_description: str = ""
    last_serviced_at: date | None = None
    mileage_km: int | None = None


class RecommendationEngine(Protocol):
    def recommend(self, payload: RecommendationInput) -> dict: ...


class RuleBasedRecommendationEngine:
    """Modular rule-based recommender designed for drop-in replacement by an AI engine later."""

    KEYWORD_RULES = [
        (
            {"ac", "cooling", "air conditioning", "vent", "odor", "smell", "compressor", "warm air"},
            ["ac-servicing", "interior-cleaning"],
            "Matches reported climate control / cabin cooling or odor symptoms.",
        ),
        (
            {"brake", "squeak", "squeal", "grinding", "stopping", "rotor", "pad", "abs", "vibration"},
            ["brake-inspection", "general-vehicle-servicing"],
            "Matches braking performance, noise, or pedal vibration indicators.",
        ),
        (
            {"oil", "engine", "knock", "sludge", "smoke", "lubrication", "filter", "rough idle"},
            ["engine-oil-change", "general-vehicle-servicing"],
            "Matches engine lubrication or periodic powertrain care keywords.",
        ),
        (
            {"scratch", "swirl", "paint", "ceramic", "dull", "oxidation", "polish", "gloss", "shine"},
            ["exterior-detailing", "full-body-detailing"],
            "Matches paintwork restoration, swirl correction, or gloss protection needs.",
        ),
        (
            {"interior", "seat", "stain", "carpet", "leather", "dust", "sanitize", "upholstery"},
            ["interior-cleaning", "full-body-detailing"],
            "Matches cabin deep-cleaning, upholstery, or sanitization needs.",
        ),
        (
            {"wash", "mud", "dirty", "foam", "rain", "wax"},
            ["car-washing", "bike-washing"],
            "Matches exterior wash and surface decontamination needs.",
        ),
        (
            {"battery", "alignment", "wheel", "suspension", "noise", "diagnostic", "check light"},
            ["other-garage-services", "general-vehicle-servicing"],
            "Matches general mechanical diagnostics or inspection indicators.",
        ),
    ]

    def recommend(self, payload: RecommendationInput) -> dict:
        qs = Service.objects.filter(
            is_active=True,
            category__is_active=True,
        ).select_related("category").prefetch_related("compatible_vehicle_types", "addons")

        if payload.vehicle_type_slug:
            qs = qs.filter(compatible_vehicle_types__slug=payload.vehicle_type_slug).distinct()

        active_services = list(qs)
        combined_text = f"{payload.desired_service} {payload.problem_description}".lower().strip()
        scored: dict[int, dict] = {}

        def add_reason(svc: Service, score: int, reason: str):
            entry = scored.setdefault(svc.id, {"service": svc, "score": 0, "reasons": []})
            entry["score"] += score
            if reason not in entry["reasons"]:
                entry["reasons"].append(reason)

        for keywords, cat_slugs, reason in self.KEYWORD_RULES:
            if any(re.search(rf"\b{re.escape(kw)}\b", combined_text) for kw in keywords):
                for svc in active_services:
                    if svc.category.slug in cat_slugs:
                        add_reason(svc, 30, reason)

        if payload.desired_service:
            tokens = [t for t in payload.desired_service.lower().split() if len(t) > 2]
            for svc in active_services:
                haystack = f"{svc.name} {svc.category.name} {svc.description}".lower()
                if any(tok in haystack for tok in tokens):
                    add_reason(svc, 20, f"Matches your requested service focus ({payload.desired_service}).")

        if payload.last_serviced_at:
            days_since = (timezone.localdate() - payload.last_serviced_at).days
            if days_since >= 180:
                for svc in active_services:
                    if svc.category.slug in ("general-vehicle-servicing", "engine-oil-change"):
                        add_reason(
                            svc,
                            25,
                            f"Last service was {days_since} days ago (over 6 months).",
                        )

        if payload.mileage_km is not None and payload.mileage_km >= 10000:
            for svc in active_services:
                if svc.category.slug in ("general-vehicle-servicing", "engine-oil-change", "brake-inspection"):
                    add_reason(
                        svc,
                        15,
                        f"Recommended periodic inspection at {payload.mileage_km:,} km mileage.",
                    )

        if not scored:
            for svc in active_services:
                if svc.is_popular:
                    add_reason(svc, 10, "Popular maintenance package compatible with your vehicle.")

        ranked = sorted(
            scored.values(),
            key=lambda item: (-item["score"], item["service"].base_price),
        )[:5]

        return {
            "disclaimer": DISCLAIMER_TEXT,
            "engine": "rule_based_v1",
            "recommendations": ranked,
        }
