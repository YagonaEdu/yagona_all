from django.db import migrations

TOKEN_LIMIT = 2_000_000
REQUEST_LIMIT = 3000


def backfill_ai_limits(apps, schema_editor):
    """Centres created before the caps existed have NULL limits (= unlimited AI spend)."""
    Tenant = apps.get_model("tenants", "Tenant")
    Tenant.objects.filter(ai_monthly_token_limit__isnull=True).update(
        ai_monthly_token_limit=TOKEN_LIMIT
    )
    Tenant.objects.filter(ai_monthly_request_limit__isnull=True).update(
        ai_monthly_request_limit=REQUEST_LIMIT
    )


class Migration(migrations.Migration):
    dependencies = [
        ("tenants", "0014_alter_tenant_ai_monthly_request_limit_and_more"),
    ]

    operations = [
        migrations.RunPython(backfill_ai_limits, migrations.RunPython.noop),
    ]
