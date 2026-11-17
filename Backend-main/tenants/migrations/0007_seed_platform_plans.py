from decimal import Decimal

from django.db import migrations


def seed_plans(apps, schema_editor):
    PlatformPlan = apps.get_model("tenants", "PlatformPlan")
    defaults = [
        {
            "code": "trial",
            "name": "Пробный",
            "description": "Пробный период",
            "default_monthly_price": Decimal("0"),
            "default_billing_cycle": "monthly",
            "duration_days": 14,
            "is_trial": True,
            "includes_crm": True,
            "includes_app": True,
            "sort_order": 10,
        },
        {
            "code": "start",
            "name": "Старт",
            "description": "Базовый пакет",
            "default_monthly_price": Decimal("500000"),
            "default_billing_cycle": "monthly",
            "duration_days": None,
            "is_trial": False,
            "includes_crm": True,
            "includes_app": False,
            "sort_order": 20,
        },
        {
            "code": "business",
            "name": "Бизнес",
            "description": "Полный пакет",
            "default_monthly_price": Decimal("1500000"),
            "default_billing_cycle": "yearly",
            "duration_days": None,
            "is_trial": False,
            "includes_crm": True,
            "includes_app": True,
            "sort_order": 30,
        },
    ]
    for item in defaults:
        PlatformPlan.objects.update_or_create(code=item["code"], defaults=item)


def unseed(apps, schema_editor):
    pass


class Migration(migrations.Migration):
    dependencies = [
        ("tenants", "0006_platform_plans"),
    ]

    operations = [
        migrations.RunPython(seed_plans, unseed),
    ]
