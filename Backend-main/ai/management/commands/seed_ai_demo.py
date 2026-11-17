from django.core.management.base import BaseCommand, CommandError

from ai.demo_data import PROFILES, seed_ai_demo
from ai.risk import collect, rank
from core.management.demo_guard import ensure_demo_seed_allowed
from tenants.models import Membership, Tenant


class Command(BaseCommand):
    help = "Yagona AI demo: students at high / medium churn risk and a math homework."

    def add_arguments(self, parser):
        parser.add_argument("--slug", default="inha", help="Tenant slug (default: inha)")
        parser.add_argument("--teacher", help="Teacher email: use their group")

    def handle(self, *args, **options):
        ensure_demo_seed_allowed()
        tenant = Tenant.objects.filter(slug=options["slug"]).first()
        if tenant is None:
            raise CommandError(f"Tenant '{options['slug']}' not found. Run seed_demo first.")
        teacher = None
        if options.get("teacher"):
            teacher = Membership.objects.filter(
                tenant=tenant, user__email=options["teacher"].lower(), role=Membership.Role.TEACHER
            ).first()
            if teacher is None:
                raise CommandError("Teacher not found in this centre.")
        group = seed_ai_demo(tenant, teacher=teacher)
        if group is None:
            raise CommandError("No group with a teacher in this centre.")
        names = {name for name, *_ in PROFILES}
        for row in rank(collect(tenant), "ru"):
            if row["name"] in names:
                self.stdout.write(f"  {row['score']:>3} {row['level']:<6} {row['name']}")
        self.stdout.write(self.style.SUCCESS(f"AI demo data in group {group.name}"))
