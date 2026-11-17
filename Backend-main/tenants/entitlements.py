"""Canonical tenant product entitlement and license-access evaluation.

Feature source: Tenant.includes_crm / Tenant.includes_app (tenant-level fields).
PlatformPlan flags are catalog defaults applied when a center is provisioned or
updated; they are not re-checked at request time and are not compared by plan name
for feature enforcement.

License status precedence (canonical):
1. is_active=False → suspended
2. licensed_until < timezone.localdate() → expired
3. trial plan (existing PlatformPlan.is_trial / Tenant.Plan.TRIAL semantics) → trial
4. else → active

Date boundary: licensed_until == localdate() remains valid for the entire local day.
Null licensed_until never expires (existing behavior).
licensed_from in the future does not block access (existing behavior; not enforced).
"""

from __future__ import annotations

from django.utils import timezone

FEATURE_CRM = "crm"
FEATURE_APP = "app"

LICENSE_ACTIVE = "active"
LICENSE_TRIAL = "trial"
LICENSE_EXPIRED = "expired"
LICENSE_SUSPENDED = "suspended"

# Maps public feature identifiers to Tenant model boolean fields.
FEATURE_FIELDS = {
    FEATURE_CRM: "includes_crm",
    FEATURE_APP: "includes_app",
}


def license_today():
    """Local calendar date used for all license boundary checks."""
    return timezone.localdate()


def tenant_has_feature(tenant, feature: str) -> bool:
    """Return whether ``tenant`` currently has ``feature`` enabled.

    Reads only the tenant row already resolved for the request (no extra queries).
    Unknown feature keys are denied.
    """
    if tenant is None:
        return False
    field = FEATURE_FIELDS.get(feature)
    if not field:
        return False
    return bool(getattr(tenant, field, False))


def resolve_tenant_license_status(tenant) -> str:
    """Canonical license status for a resolved tenant row.

    Does not invent grace periods. Does not use browser time or naive now().
    """
    if tenant is None:
        return LICENSE_SUSPENDED
    if not tenant.is_active:
        return LICENSE_SUSPENDED
    until = tenant.licensed_until
    if until is not None and until < license_today():
        return LICENSE_EXPIRED
    plan_is_trial = getattr(tenant, "plan_is_trial", None)
    if plan_is_trial is None:
        from tenants.models import PlatformPlan, Tenant

        plan_is_trial = (
            tenant.plan == Tenant.Plan.TRIAL
            or PlatformPlan.objects.filter(code=tenant.plan, is_trial=True).exists()
        )
    if plan_is_trial:
        return LICENSE_TRIAL
    return LICENSE_ACTIVE


def enforce_tenant_license_access(tenant) -> str:
    """Raise the canonical denial when business access is restricted.

    Returns the effective status when access is allowed.
    """
    from core.exceptions import LicenseExpired, TenantSuspended

    status = resolve_tenant_license_status(tenant)
    if status == LICENSE_SUSPENDED:
        raise TenantSuspended(license_status=status)
    if status == LICENSE_EXPIRED:
        raise LicenseExpired(
            license_status=status,
            licensed_until=tenant.licensed_until if tenant else None,
        )
    return status


def build_tenant_access_payload(tenant) -> dict:
    """Safe current-tenant access bootstrap for education-center clients.

    Contains only effective features, plan display fields, and license status
    needed for restricted UI — not full settings, documents, or integrations.
    Uses the same canonical license status as business-API enforcement.
    """
    from tenants.models import PlatformPlan

    plan = PlatformPlan.objects.filter(code=tenant.plan).first()
    license_status = resolve_tenant_license_status(tenant)
    today = license_today()
    days_left = None
    if tenant.licensed_until:
        days_left = (tenant.licensed_until - today).days
    display_status = license_status
    if license_status == LICENSE_ACTIVE and days_left is not None and 0 <= days_left <= 14:
        display_status = "expiring_soon"

    return {
        "features": {
            FEATURE_CRM: tenant_has_feature(tenant, FEATURE_CRM),
            FEATURE_APP: tenant_has_feature(tenant, FEATURE_APP),
        },
        "plan": {
            "code": tenant.plan,
            "name": plan.name if plan else tenant.plan,
        },
        "subscription": {
            "status": display_status,
            "license_status": license_status,
            "licensed_from": tenant.licensed_from,
            "licensed_until": tenant.licensed_until,
            "days_left": days_left,
            "is_trial": bool(plan.is_trial) if plan else False,
        },
    }
