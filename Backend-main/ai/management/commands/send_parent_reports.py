from django.core.management.base import BaseCommand

from ai.tasks import send_weekly_parent_reports


class Command(BaseCommand):
    help = "Queue the weekly AI report to parents for every active centre (or --tenant)."

    def add_arguments(self, parser):
        parser.add_argument("--tenant", help="Tenant id")
        parser.add_argument("--language", choices=["uz", "ru", "en"])

    def handle(self, *args, **options):
        result = send_weekly_parent_reports(options.get("tenant"), options.get("language"))
        total = sum(result.values())
        self.stdout.write(self.style.SUCCESS(f"Queued {total} parent reports"))
