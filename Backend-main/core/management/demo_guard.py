from django.conf import settings
from django.core.management.base import CommandError


def ensure_demo_seed_allowed():
    """Demo seeds create accounts with known passwords: never against a production database."""
    # DEMO_SEED_WITHOUT_DEBUG is an explicit opt-in used only by the test settings.
    if not (settings.DEBUG or getattr(settings, "DEMO_SEED_WITHOUT_DEBUG", False)):
        raise CommandError("Demo seeds use a known password and run only with DEBUG=True.")
    if not getattr(settings, "DEMO_SEED_ALLOWED", True):
        raise CommandError("Demo data is disabled in production settings (DEMO_SEED_ALLOWED).")


def demo_student_password(student):
    """Known demo password (phone + centre name) for local demo data only; real students get a
    random one from students.services.temporary_student_password."""
    return f"{student.phone}{student.tenant.name}"
