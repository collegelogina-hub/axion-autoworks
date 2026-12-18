from datetime import timedelta
from decimal import Decimal
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone
from apps.catalog.models import Service, ServiceAddOn, ServiceCategory, VehicleType
from apps.loyalty.models import LoyaltyConfiguration, Offer
from apps.operations.models import BusinessSettings, Review, ServiceBay


class Command(BaseCommand):
    help = "Seeds vehicle types, 10 service categories, services, add-ons, service bays, settings, and reviews."

    @transaction.atomic
    def handle(self, *args, **options):
        BusinessSettings.get_solo()

        vehicle_types_data = [
            ("Car", "car", "car", 1),
            ("SUV / 4x4", "suv", "truck", 2),
            ("Bike", "bike", "bike", 3),
            ("Scooter", "scooter", "gauge", 4),
        ]
        vt_map = {}
        for name, slug, icon, order in vehicle_types_data:
            vt, _ = VehicleType.objects.update_or_create(
                slug=slug,
                defaults={"name": name, "icon": icon, "sort_order": order, "is_active": True},
            )
            vt_map[slug] = vt

        bays_data = [
            ("BAY-01", "Detailing Studio Bay", ["car", "suv"]),
            ("BAY-02", "Express Wash & Two-Wheeler Bay", ["car", "suv", "bike", "scooter"]),
            ("BAY-03", "Mechanical & AC Diagnostics Bay", ["car", "suv", "bike", "scooter"]),
        ]
        for code, name, vt_slugs in bays_data:
            bay, _ = ServiceBay.objects.update_or_create(
                code=code, defaults={"name": name, "is_active": True}
            )
            bay.supported_vehicle_types.set([vt_map[s] for s in vt_slugs])

        categories_data = [
            ("Car Washing", "car-washing", "pH-neutral snow foam, two-bucket hand wash & chassis rinse.", "droplets", 1),
            ("Bike Washing", "bike-washing", "Precision high-pressure wash, chain degreasing & lube.", "sparkles", 2),
            ("Interior Cleaning", "interior-cleaning", "Deep cabin vacuuming, steam sanitization & leather conditioning.", "armchair", 3),
            ("Exterior Detailing", "exterior-detailing", "Clay bar decontamination, multi-stage paint correction & wax.", "shield", 4),
            ("Full Body Detailing", "full-body-detailing", "Complete interior + exterior restoration & ceramic sealants.", "gem", 5),
            ("General Vehicle Servicing", "general-vehicle-servicing", "Comprehensive periodic inspection, fluids & filters.", "wrench", 6),
            ("Engine Oil Change", "engine-oil-change", "OEM-grade synthetic oil replacement & filter service.", "fuel", 7),
            ("Brake Inspection", "brake-inspection", "Pad wear check, rotor inspection, caliper & brake fluid service.", "disc", 8),
            ("AC Servicing", "ac-servicing", "Refrigerant recovery, leak test, coil flush & cabin filter.", "wind", 9),
            ("Other Garage Services", "other-garage-services", "Diagnostics, battery health, wheel care & custom requests.", "settings", 10),
        ]
        cat_map = {}
        for name, slug, desc, icon, order in categories_data:
            cat, _ = ServiceCategory.objects.update_or_create(
                slug=slug,
                defaults={
                    "name": name,
                    "description": desc,
                    "icon": icon,
                    "sort_order": order,
                    "is_active": True,
                },
            )
            cat_map[slug] = cat

        services_data = [
            {
                "category": "car-washing",
                "name": "Precision Snow Foam Car Wash",
                "slug": "precision-snow-foam-car-wash",
                "description": "Thick pH-neutral snow foam pre-soak, microfiber two-bucket wash, alloy wheel decontamination, underbody rinse, and streak-free glass finish.",
                "vehicles": ["car", "suv"],
                "pricing_type": Service.PRICING_FIXED,
                "base_price": Decimal("799.00"),
                "duration": 45,
                "is_popular": True,
                "image_url": "/images/service-wash.jpg",
                "included_work": [
                    "pH-neutral snow foam pre-wash",
                    "Alloy wheel & brake dust deep clean",
                    "Microfiber hand wash & compressed air dry",
                    "Interior vacuum & dashboard wipe-down",
                    "Tire dressing & glass polish",
                ],
                "addons": [
                    ("Underbody Anti-Rust Rinse", "High-pressure under-chassis wash", Decimal("299.00"), 15),
                    ("Spray Ceramic Top-Coat", "90-day hydrophobic gloss booster", Decimal("499.00"), 20),
                ],
            },
            {
                "category": "bike-washing",
                "name": "Two-Wheeler Foam Wash & Chain Care",
                "slug": "two-wheeler-foam-wash-chain-care",
                "description": "Safe low-pressure sensor-friendly foam wash for motorcycles and scooters, paired with chain degreasing and ceramic chain lubrication.",
                "vehicles": ["bike", "scooter"],
                "pricing_type": Service.PRICING_FIXED,
                "base_price": Decimal("349.00"),
                "duration": 35,
                "is_popular": True,
                "image_url": "/images/service-bike.jpg",
                "included_work": [
                    "Sensor-safe snow foam wash",
                    "Chain & sprocket degreasing",
                    "O-ring safe synthetic chain lube",
                    "Matte/gloss tank & fairing protectant",
                ],
                "addons": [
                    ("Chrome & Exhaust Polishing", "Removes heat tarnish on pipes", Decimal("249.00"), 20),
                ],
            },
            {
                "category": "interior-cleaning",
                "name": "Deep Cabin Steam & Leather Spa",
                "slug": "deep-cabin-steam-leather-spa",
                "description": "Medical-grade dry steam sanitization across vents, carpets, and upholstery, followed by pH-balanced leather nourishment.",
                "vehicles": ["car", "suv"],
                "pricing_type": Service.PRICING_STARTING,
                "base_price": Decimal("1899.00"),
                "duration": 90,
                "is_popular": False,
                "image_url": "/images/service-interior.jpg",
                "included_work": [
                    "Deep extraction vacuuming of seats & mats",
                    "140°C dry steam sanitization of AC vents",
                    "Fabric stain treatment or leather conditioning",
                    "UV-matte trim & console dressing",
                ],
                "addons": [
                    ("Ozone Cabin Odor Neutralizer", "Eliminates persistent smoke/pet odors", Decimal("599.00"), 30),
                ],
            },
            {
                "category": "exterior-detailing",
                "name": "2-Stage Paint Correction & Gloss Seal",
                "slug": "two-stage-paint-correction",
                "description": "Iron fallout removal, clay bar treatment, and dual-action machine compounding & polishing to remove up to 85% of swirl marks.",
                "vehicles": ["car", "suv", "bike"],
                "pricing_type": Service.PRICING_STARTING,
                "base_price": Decimal("4499.00"),
                "duration": 180,
                "is_popular": True,
                "image_url": "/images/service-detailing.jpg",
                "included_work": [
                    "Iron & tar chemical decontamination",
                    "Fine-grade clay bar treatment",
                    "2-stage rotary/DA swirl & haze correction",
                    "6-month SiO2 polymer paint sealant",
                ],
                "addons": [
                    ("Headlight Restoration", "UV sanding & optical clear coat", Decimal("899.00"), 45),
                    ("Windshield Rain Repellent", "Hydrophobic glass coating", Decimal("499.00"), 20),
                ],
            },
            {
                "category": "full-body-detailing",
                "name": "9H Ceramic Armour Complete Package",
                "slug": "ceramic-armour-complete-package",
                "description": "Our flagship studio transformation: full exterior multi-stage paint correction, 9H ceramic coating, engine bay dressing, and deep interior spa.",
                "vehicles": ["car", "suv"],
                "pricing_type": Service.PRICING_STARTING,
                "base_price": Decimal("11999.00"),
                "duration": 300,
                "is_popular": True,
                "image_url": "/images/hero-garage.jpg",
                "included_work": [
                    "3-stage mirror paint correction",
                    "Dual-layer 9H ceramic paint protection",
                    "Full interior steam & leather conditioning",
                    "Alloy wheel & glass ceramic coat",
                    "Engine bay safe degrease & satin dress",
                ],
                "addons": [
                    ("PPF Door Edge & Cup Guard", "Self-healing urethane film strips", Decimal("1499.00"), 30),
                ],
            },
            {
                "category": "general-vehicle-servicing",
                "name": "40-Point Periodic Maintenance Service",
                "slug": "40-point-periodic-maintenance",
                "description": "Comprehensive mechanical health check covering fluids, filters, suspension, battery, OBD-II scan, and road-test verification.",
                "vehicles": ["car", "suv", "bike", "scooter"],
                "pricing_type": Service.PRICING_STARTING,
                "base_price": Decimal("2499.00"),
                "duration": 120,
                "is_popular": True,
                "image_url": "/images/service-mechanical.jpg",
                "included_work": [
                    "OBD-II electronic fault code scan",
                    "Air, cabin & fuel filter inspection",
                    "Coolant, brake & steering fluid top-up",
                    "Suspension, bush & tire tread check",
                    "Battery load & alternator output test",
                ],
                "addons": [
                    ("Engine Bay Flush", "Pre-drain internal sludge cleaner", Decimal("499.00"), 20),
                ],
            },
            {
                "category": "engine-oil-change",
                "name": "Fully Synthetic Engine Oil & Filter Service",
                "slug": "synthetic-engine-oil-filter-service",
                "description": "Precision drain and refill using API SP / ACEA certified fully synthetic motor oil with genuine OEM oil filter replacement.",
                "vehicles": ["car", "suv", "bike", "scooter"],
                "pricing_type": Service.PRICING_STARTING,
                "base_price": Decimal("2199.00"),
                "duration": 60,
                "is_popular": False,
                "image_url": "/images/service-mechanical.jpg",
                "included_work": [
                    "Old oil drain & sump plug washer replacement",
                    "OEM oil filter replacement",
                    "Fully synthetic oil refill to spec",
                    "Service interval indicator reset",
                ],
                "addons": [
                    ("Air Filter Replacement", "Fresh OEM intake air filter", Decimal("450.00"), 15),
                ],
            },
            {
                "category": "brake-inspection",
                "name": "Precision Brake Overhaul & Fluid Bleed",
                "slug": "precision-brake-overhaul",
                "description": "Complete inspection of brake pads, shoes, rotors, caliper slide pins, and moisture check on DOT-4 hydraulic brake fluid.",
                "vehicles": ["car", "suv", "bike", "scooter"],
                "pricing_type": Service.PRICING_STARTING,
                "base_price": Decimal("1299.00"),
                "duration": 60,
                "is_popular": False,
                "image_url": "/images/service-mechanical.jpg",
                "included_work": [
                    "Front & rear pad/disc thickness measurement",
                    "Caliper slide-pin cleaning & high-temp grease",
                    "Rotor run-out & scoring inspection",
                    "Brake fluid moisture & level check",
                ],
                "addons": [
                    ("Full DOT-4 Brake Fluid Flush", "Complete hydraulic line bleed", Decimal("699.00"), 30),
                ],
            },
            {
                "category": "ac-servicing",
                "name": "Climate Control & AC Cooling Service",
                "slug": "climate-control-ac-service",
                "description": "Automated refrigerant recovery & recharge, UV leak detection, condenser cleaning, and antibacterial evaporator foam flush.",
                "vehicles": ["car", "suv"],
                "pricing_type": Service.PRICING_STARTING,
                "base_price": Decimal("1999.00"),
                "duration": 90,
                "is_popular": False,
                "image_url": "/images/service-interior.jpg",
                "included_work": [
                    "Vent temperature & compressor pressure test",
                    "R134a / R1234yf gas recovery & recharge",
                    "Condenser fin chemical rinse",
                    "Cabin pollen filter inspection & vent sanitization",
                ],
                "addons": [
                    ("Activated Carbon Cabin Filter", "Upgraded HEPA/carbon filter", Decimal("650.00"), 15),
                ],
            },
            {
                "category": "other-garage-services",
                "name": "OBD-II Diagnostics & Electrical Health Check",
                "slug": "obd-diagnostics-electrical-check",
                "description": "Dealer-level computer diagnostics for warning lights, battery drain, charging systems, and sensor calibration.",
                "vehicles": ["car", "suv", "bike"],
                "pricing_type": Service.PRICING_FIXED,
                "base_price": Decimal("899.00"),
                "duration": 45,
                "is_popular": False,
                "image_url": "/images/service-mechanical.jpg",
                "included_work": [
                    "Full ECU/TCM/ABS module fault scan",
                    "Live sensor telemetry inspection",
                    "Battery CCA & starter cranking analysis",
                    "Detailed digital inspection summary",
                ],
                "addons": [],
            },
            {
                "category": "car-washing",
                "name": "Express High-Pressure Wash & Vacuum",
                "slug": "express-high-pressure-wash-vacuum",
                "description": "Fast daily-maintenance exterior pressure rinse, foam body wash, quick interior vacuum, and clear glass wipe.",
                "vehicles": ["car", "suv"],
                "pricing_type": Service.PRICING_FIXED,
                "base_price": Decimal("499.00"),
                "duration": 30,
                "is_popular": False,
                "image_url": "/images/service-wash.jpg",
                "included_work": [
                    "Wheel arch & lower sill high-pressure flush",
                    "pH-neutral active foam body wash",
                    "Cabin floor mat & seat quick vacuum",
                    "Streak-free windshield & mirror wipe",
                ],
                "addons": [
                    ("Dashboard UV Satin Dress", "Non-greasy matte interior trim shield", Decimal("199.00"), 10),
                ],
            },
            {
                "category": "bike-washing",
                "name": "Superbike Precision Wash & Teflon Coat",
                "slug": "superbike-precision-wash-teflon-coat",
                "description": "Delicate electronics-safe two-wheeler wash paired with chain cleaning, ceramic chain lube, and PTFE gloss protection.",
                "vehicles": ["bike", "scooter"],
                "pricing_type": Service.PRICING_FIXED,
                "base_price": Decimal("599.00"),
                "duration": 45,
                "is_popular": False,
                "image_url": "/images/service-bike.jpg",
                "included_work": [
                    "Low-pressure micro-mist foam wash",
                    "Full chain, sprocket & swingarm degrease",
                    "PTFE synthetic wax coat on tank & fairing",
                    "Visor & digital cluster anti-static wipe",
                ],
                "addons": [],
            },
            {
                "category": "interior-cleaning",
                "name": "Anti-Bacterial Steam & Stain Extraction",
                "slug": "anti-bacterial-steam-stain-extraction",
                "description": "Targeted interior wet-extraction and 140°C dry steam sanitizing for spilled drinks, muddy carpets, and fabric upholstery.",
                "vehicles": ["car", "suv"],
                "pricing_type": Service.PRICING_FIXED,
                "base_price": Decimal("1299.00"),
                "duration": 60,
                "is_popular": False,
                "image_url": "/images/service-interior.jpg",
                "included_work": [
                    "Deep extraction vacuuming across carpets & trunk",
                    "Targeted enzyme fabric spot & stain lift",
                    "Dry-steam vent & door-card sanitization",
                    "Anti-odor cabin mist treatment",
                ],
                "addons": [
                    ("Headliner Delicate Foam Clean", "Roof fabric stain safe clean", Decimal("499.00"), 25),
                ],
            },
            {
                "category": "exterior-detailing",
                "name": "1-Year Ceramic Hybrid Shield & Gloss Polish",
                "slug": "one-year-ceramic-hybrid-shield",
                "description": "Single-stage gloss enhancement polish sealed with a durable SiO2 ceramic-infused shield for deep hydrophobic beading.",
                "vehicles": ["car", "suv", "bike"],
                "pricing_type": Service.PRICING_STARTING,
                "base_price": Decimal("6999.00"),
                "duration": 210,
                "is_popular": True,
                "image_url": "/images/service-detailing.jpg",
                "included_work": [
                    "Chemical iron & tar decontamination + clay bar",
                    "Single-stage DA gloss refining polish",
                    "12-month SiO2 hybrid ceramic paint shield",
                    "Hydrophobic trim & glass perimeter seal",
                ],
                "addons": [
                    ("Alloy Face Ceramic Coat", "Heat-resistant brake dust barrier", Decimal("1199.00"), 30),
                ],
            },
            {
                "category": "other-garage-services",
                "name": "Wheel Alignment, Balancing & Rotation",
                "slug": "wheel-alignment-balancing-rotation",
                "description": "Precision 4-wheel toe/camber alignment verification, computerized weight balancing, and tread-depth optimized tire rotation.",
                "vehicles": ["car", "suv"],
                "pricing_type": Service.PRICING_FIXED,
                "base_price": Decimal("1199.00"),
                "duration": 60,
                "is_popular": False,
                "image_url": "/images/service-mechanical.jpg",
                "included_work": [
                    "4-wheel laser camber, caster & toe check",
                    "Computerized wheel spin & clip/stick balance",
                    "Cross-pattern tire rotation & nitrogen top-up",
                    "Steering center & pull-test verification",
                ],
                "addons": [],
            },
            {
                "category": "other-garage-services",
                "name": "Battery Health, Terminal & Charging Service",
                "slug": "battery-health-terminal-charging-service",
                "description": "Cold-cranking amps (CCA) load diagnostic, alternator ripple test, terminal desulfation, and anti-corrosion terminal seal.",
                "vehicles": ["car", "suv", "bike", "scooter"],
                "pricing_type": Service.PRICING_FIXED,
                "base_price": Decimal("599.00"),
                "duration": 30,
                "is_popular": False,
                "image_url": "/images/service-mechanical.jpg",
                "included_work": [
                    "Digital CCA load & state-of-health test",
                    "Alternator charging voltage & diode check",
                    "Battery post wire-brush & terminal grease seal",
                    "Parasitic drain baseline reading",
                ],
                "addons": [],
            },
        ]

        for item in services_data:
            svc, _ = Service.objects.update_or_create(
                slug=item["slug"],
                defaults={
                    "category": cat_map[item["category"]],
                    "name": item["name"],
                    "description": item["description"],
                    "pricing_type": item["pricing_type"],
                    "base_price": item["base_price"],
                    "estimated_duration_minutes": item["duration"],
                    "included_work": item["included_work"],
                    "image_url": item["image_url"],
                    "is_popular": item["is_popular"],
                    "is_active": True,
                },
            )
            svc.compatible_vehicle_types.set([vt_map[v] for v in item["vehicles"]])
            for addon_name, addon_desc, addon_price, addon_dur in item["addons"]:
                ServiceAddOn.objects.update_or_create(
                    service=svc,
                    name=addon_name,
                    defaults={
                        "description": addon_desc,
                        "price": addon_price,
                        "duration_minutes": addon_dur,
                        "is_active": True,
                    },
                )

        if not Review.objects.exists():
            reviews = [
                (
                    "Rohan Kulkarni",
                    "BMW 330i M Sport",
                    5,
                    "Booked the 2-stage paint correction online. The slot confirmation was instant, and the gloss clarity on my black paint is genuinely showroom-grade.",
                ),
                (
                    "Meera Deshmukh",
                    "Hyundai Creta SX",
                    5,
                    "Brought my SUV in for AC servicing and cabin steam spa. Transparent billing with zero surprise add-ons and live status updates while I worked.",
                ),
                (
                    "Arjun Nair",
                    "Triumph Street Triple RS",
                    5,
                    "Finally a garage that understands sensor-safe bike washing and proper O-ring chain care. Bay 2 technicians knew every torque spec.",
                ),
            ]
            for name, vehicle, rating, comment in reviews:
                Review.objects.create(
                    customer_name=name,
                    vehicle_label=vehicle,
                    rating=rating,
                    comment=comment,
                    is_published=True,
                )

        LoyaltyConfiguration.get_solo()

        now = timezone.now()
        car_wash_svc = Service.objects.filter(slug="precision-snow-foam-car-wash").first()
        car_wash_cat = cat_map.get("car-washing")
        detailing_svc = Service.objects.filter(slug="two-stage-paint-correction").first()

        next_wash_offer, _ = Offer.objects.update_or_create(
            slug="next-car-wash-30-off",
            defaults={
                "title": "30% Off Your Next Car Wash",
                "description": "Complete and pay for your first eligible car wash to automatically unlock 30% off your second car wash within 30 days.",
                "image_url": "/images/service-wash.jpg",
                "offer_type": Offer.TYPE_NEXT_SERVICE,
                "discount_type": Offer.DISCOUNT_PERCENTAGE,
                "discount_value": Decimal("30.00"),
                "min_bill_amount": Decimal("500.00"),
                "max_discount_amount": Decimal("500.00"),
                "start_at": now - timedelta(days=1),
                "end_at": now + timedelta(days=365),
                "is_active": True,
                "per_customer_limit": 1,
                "qualification_validity_days": 30,
                "customer_eligibility_rule": Offer.ELIGIBILITY_QUALIFIED,
                "require_paid_for_trigger": True,
            },
        )
        if car_wash_svc:
            next_wash_offer.eligible_services.set([car_wash_svc])
        if car_wash_cat:
            next_wash_offer.trigger_service_categories.set([car_wash_cat])

        welcome_offer, _ = Offer.objects.update_or_create(
            slug="studio-paint-gloss-10-off",
            defaults={
                "title": "10% Off Paint Correction Studio",
                "description": "Enjoy 10% off 2-Stage Paint Correction & Gloss Seal on your car or SUV.",
                "image_url": "/images/service-detailing.jpg",
                "offer_type": Offer.TYPE_CAMPAIGN,
                "discount_type": Offer.DISCOUNT_PERCENTAGE,
                "discount_value": Decimal("10.00"),
                "min_bill_amount": Decimal("2000.00"),
                "max_discount_amount": Decimal("1000.00"),
                "start_at": now - timedelta(days=1),
                "end_at": now + timedelta(days=180),
                "is_active": True,
                "per_customer_limit": 1,
                "customer_eligibility_rule": Offer.ELIGIBILITY_ALL,
            },
        )
        if detailing_svc:
            welcome_offer.eligible_services.set([detailing_svc])

        self.stdout.write(
            self.style.SUCCESS(
                f"Seeded {VehicleType.objects.count()} vehicle types, "
                f"{ServiceCategory.objects.count()} categories, "
                f"{Service.objects.count()} services, "
                f"{ServiceBay.objects.count()} bays, {Review.objects.count()} reviews, "
                f"and {Offer.objects.count()} offers."
            )
        )
