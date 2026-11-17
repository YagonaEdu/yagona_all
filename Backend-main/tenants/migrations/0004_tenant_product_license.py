from datetime import date, timedelta

from django.db import migrations, models


def fill_existing_licenses(apps, schema_editor):
    Tenant = apps.get_model("tenants", "Tenant")
    today = date.today()
    Tenant.objects.filter(licensed_from__isnull=True).update(
        licensed_from=today,
        licensed_until=today + timedelta(days=365),
        plan="business",
        includes_crm=True,
        includes_app=True,
    )


class Migration(migrations.Migration):

    dependencies = [
        ("tenants", "0003_student_user_login"),
    ]

    operations = [
        migrations.AddField(
            model_name="tenant",
            name="billing_cycle",
            field=models.CharField(
                choices=[("monthly", "Monthly"), ("yearly", "Yearly")],
                default="yearly",
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name="tenant",
            name="includes_app",
            field=models.BooleanField(default=True),
        ),
        migrations.AddField(
            model_name="tenant",
            name="includes_crm",
            field=models.BooleanField(default=True),
        ),
        migrations.AddField(
            model_name="tenant",
            name="licensed_from",
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="tenant",
            name="licensed_until",
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="tenant",
            name="monthly_price",
            field=models.DecimalField(decimal_places=2, default=0, max_digits=14),
        ),
        migrations.AddField(
            model_name="tenant",
            name="plan",
            field=models.CharField(
                choices=[("trial", "Trial"), ("start", "Start"), ("business", "Business")],
                default="business",
                max_length=20,
            ),
        ),
        migrations.RunPython(fill_existing_licenses, migrations.RunPython.noop),
    ]
