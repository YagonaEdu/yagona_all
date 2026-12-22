"""Lost phone and no recovery codes: switch the second step off from the server console."""

from django.core.management.base import BaseCommand, CommandError

from audit.models import record_platform
from users.models import TwoFactor, User


class Command(BaseCommand):
    help = "Turn off two-factor sign-in for one platform admin."

    def add_arguments(self, parser):
        parser.add_argument("email")

    def handle(self, *args, **options):
        user = User.objects.filter(email__iexact=options["email"].strip()).first()
        if user is None:
            raise CommandError("No user with this email.")
        deleted, _ = TwoFactor.objects.filter(user=user).delete()
        if not deleted:
            self.stdout.write("Two-factor sign-in was not enabled.")
            return
        record_platform(actor=user, action="auth.2fa_off", changes={"place": "console"})
        self.stdout.write(self.style.SUCCESS(f"Two-factor sign-in is off for {user.email}."))
