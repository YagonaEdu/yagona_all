from django.core.management.base import BaseCommand
from django.db import transaction

from crm.models import LeadStage
from tenants.models import Membership, Tenant
from users.models import User


class Command(BaseCommand):
    help = "Create the first tenant, owner, and default CRM pipeline."

    def add_arguments(self, parser):
        parser.add_argument("--name", required=True)
        parser.add_argument("--slug", required=True)
        parser.add_argument("--email", required=True)
        parser.add_argument("--password", required=True)

    @transaction.atomic
    def handle(self, *args, **options):
        tenant, _ = Tenant.objects.get_or_create(
            slug=options["slug"], defaults={"name": options["name"]}
        )
        user, created = User.objects.get_or_create(
            email=options["email"].lower(),
            defaults={"is_active": True},
        )
        if created or not user.has_usable_password():
            user.set_password(options["password"])
            user.save(update_fields=["password"])
        Membership.objects.update_or_create(
            tenant=tenant,
            user=user,
            defaults={"role": Membership.Role.OWNER, "is_active": True},
        )
        stages = [
            ("New", 10, False, False),
            ("Contacted", 20, False, False),
            ("Trial lesson", 30, False, False),
            ("Won", 40, True, False),
            ("Lost", 50, False, True),
        ]
        for name, position, is_won, is_lost in stages:
            LeadStage.objects.update_or_create(
                tenant=tenant,
                position=position,
                defaults={"name": name, "is_won": is_won, "is_lost": is_lost},
            )
        self.stdout.write(self.style.SUCCESS(f"Tenant ready: {tenant.id}"))
