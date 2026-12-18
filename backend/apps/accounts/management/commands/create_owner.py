import os
from django.core.management.base import BaseCommand, CommandError
from apps.accounts.models import Staff, User


class Command(BaseCommand):
    help = "Create or promote the garage owner account securely."

    def add_arguments(self, parser):
        parser.add_argument("--email", type=str, help="Owner email address")
        parser.add_argument("--password", type=str, help="Owner password")
        parser.add_argument("--name", type=str, default="Garage Owner", help="Owner full name")
        parser.add_argument("--phone", type=str, default="", help="Owner phone number")

    def handle(self, *args, **options):
        email = (options.get("email") or os.getenv("INITIAL_OWNER_EMAIL", "")).strip().lower()
        password = options.get("password") or os.getenv("INITIAL_OWNER_PASSWORD", "")
        name = options.get("name", "Garage Owner").strip()
        phone = options.get("phone", "").strip()

        if not email or not password:
            raise CommandError(
                "Both --email and --password (or INITIAL_OWNER_EMAIL / INITIAL_OWNER_PASSWORD env vars) are required."
            )

        parts = name.split(" ", 1)
        first_name = parts[0]
        last_name = parts[1] if len(parts) > 1 else ""

        user = User.objects.filter(email__iexact=email).first()
        if user:
            user.role = User.ROLE_OWNER
            user.is_staff = True
            user.is_superuser = True
            user.set_password(password)
            user.save()
            action = "Updated"
        else:
            username = email.split("@")[0][:24]
            counter = 1
            base = username
            while User.objects.filter(username=username).exists():
                username = f"{base}_{counter}"
                counter += 1
            user = User.objects.create_superuser(
                username=username,
                email=email,
                password=password,
                first_name=first_name,
                last_name=last_name,
                phone=phone,
                role=User.ROLE_OWNER,
            )
            action = "Created"

        Staff.objects.get_or_create(
            user=user,
            defaults={
                "display_name": name,
                "specialty": "Garage Director",
                "working_days": [0, 1, 2, 3, 4, 5, 6],
                "can_manage_bookings": True,
                "can_manage_catalog": True,
                "can_manage_settings": True,
            },
        )
        self.stdout.write(self.style.SUCCESS(f"{action} owner account: {email}"))
