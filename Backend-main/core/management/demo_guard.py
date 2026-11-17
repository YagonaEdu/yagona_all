from django.conf import settings
from django.core.management.base import CommandError


def ensure_demo_seed_allowed():
    """Demo seeds create accounts with known passwords: never against a production database."""
    if not getattr(settings, "DEMO_SEED_ALLOWED", True):
        raise CommandError("Demo data is disabled in production settings (DEMO_SEED_ALLOWED).")


def demo_student_password(student):
    """Known demo password (phone + centre name) for local demo data only; real students get a
    random one from students.services.temporary_student_password."""
    return f"{student.phone}{student.tenant.name}"
