DEFAULT_CENTER_SETTINGS = {
    "education": {
        "default_lesson_duration_minutes": 90,
        "default_group_capacity": 12,
        "working_days": [1, 2, 3, 4, 5, 6],
        "working_hours_start": "09:00",
        "working_hours_end": "21:00",
        "default_schedule_view": "week",
        "first_weekday": 1,
        "trial_lesson_duration_minutes": 60,
    },
    "finance": {
        "payment_due_day": 10,
        "grace_period_days": 5,
        "debt_warning_threshold": 0,
        "default_payment_method": "cash",
        "payment_reminder_days": 3,
        "allowed_payment_methods": ["cash", "card", "bank_transfer", "click", "payme"],
        "payment_reminders_enabled": True,
        "show_debtors_on_dashboard": True,
    },
    "notifications": {
        "payment": True,
        "debt": True,
        "attendance": True,
        "schedule": True,
        "crm": True,
        "students": True,
        "staff": True,
        "system": True,
        "trial": True,
        "channel_in_app": True,
        "channel_push": True,
        "channel_email": False,
        # granular reception prefs (persist in same bag)
        "crm_new_lead": True,
        "crm_followup_today": True,
        "crm_followup_overdue": True,
        "students_new": True,
        "attendance_unmarked": True,
        "schedule_conflict": True,
        "schedule_no_teacher": True,
        "payment_received": True,
        "payment_overdue": True,
        "trial_today": True,
        "trial_no_show": True,
    },
    "reception": {
        "default_lead_source": "manual",
        "default_followup_days": 1,
        "show_overdue_followups": True,
        "warn_duplicate_phone": True,
        "warn_duplicate_email": True,
        "quick_actions": [
            "visitor",
            "student",
            "trial",
            "payment",
            "find_student",
            "find_teacher",
            "notify",
        ],
        "ui_language": "ru",
        "date_format": "dd.mm.yyyy",
        "table_density": "normal",
        "default_schedule_view": "week",
        "first_weekday": 1,
    },
}

ADMIN_ALLOWED_TENANT_FIELDS = frozenset(
    {
        "name",
        "short_name",
        "description",
        "language",
        "timezone",
        "currency",
        "contact_phone",
        "contact_phone_secondary",
        "contact_email",
        "telegram",
        "website",
        "city",
        "legal_address",
        "center_settings",
    }
)

OWNER_ONLY_TENANT_FIELDS = frozenset(
    {
        "legal_name",
        "stir",
        "director_name",
        "contract_number",
        "contract_signed_on",
        "primary_color",
        "secondary_color",
        "logo",
        "plan",
        "billing_cycle",
        "monthly_price",
        "licensed_from",
        "licensed_until",
        "is_active",
    }
)


def _coerce_value(default_value, value):
    if isinstance(default_value, bool):
        return bool(value)
    if isinstance(default_value, int):
        try:
            return int(value)
        except (TypeError, ValueError):
            return default_value
    if isinstance(default_value, list):
        if not isinstance(value, list):
            return list(default_value)
        if default_value and isinstance(default_value[0], int):
            cleaned = []
            for item in value:
                try:
                    cleaned.append(int(item))
                except (TypeError, ValueError):
                    continue
            return cleaned
        return [str(item) for item in value if item is not None]
    if value is None:
        return ""
    return str(value)


def merge_center_settings(raw):
    """Deep-merge stored JSON with defaults; keep known keys only."""
    result = {section: dict(values) for section, values in DEFAULT_CENTER_SETTINGS.items()}
    # copy lists so callers don't mutate defaults
    for values in result.values():
        for key, default_value in list(values.items()):
            if isinstance(default_value, list):
                values[key] = list(default_value)

    if not isinstance(raw, dict):
        return result

    for section, defaults in DEFAULT_CENTER_SETTINGS.items():
        incoming = raw.get(section)
        if not isinstance(incoming, dict):
            continue
        for key, default_value in defaults.items():
            if key not in incoming:
                continue
            result[section][key] = _coerce_value(default_value, incoming[key])
    return result
