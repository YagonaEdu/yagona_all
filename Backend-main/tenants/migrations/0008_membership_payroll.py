from decimal import Decimal

from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("tenants", "0007_seed_platform_plans"),
    ]

    operations = [
        migrations.AddField(
            model_name="membership",
            name="position",
            field=models.CharField(blank=True, default="", max_length=150),
        ),
        migrations.AddField(
            model_name="membership",
            name="hired_on",
            field=models.DateField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="membership",
            name="payment_type",
            field=models.CharField(
                blank=True,
                choices=[
                    ("fixed", "Fixed salary"),
                    ("per_lesson", "Per lesson"),
                    ("hourly", "Hourly"),
                ],
                default="",
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name="membership",
            name="salary_rate",
            field=models.DecimalField(decimal_places=2, default=Decimal("0"), max_digits=14),
        ),
        migrations.AddField(
            model_name="membership",
            name="salary_paid_month",
            field=models.DecimalField(decimal_places=2, default=Decimal("0"), max_digits=14),
        ),
        migrations.AddField(
            model_name="membership",
            name="last_payout_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="membership",
            name="last_payout_amount",
            field=models.DecimalField(blank=True, decimal_places=2, max_digits=14, null=True),
        ),
    ]
