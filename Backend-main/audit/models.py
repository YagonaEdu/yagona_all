from django.conf import settings
from django.db import models

from core.models import TenantModel


class AuditLog(TenantModel):
    # Money/audit history survives: a centre with records is deactivated, never deleted.
    tenant = models.ForeignKey("tenants.Tenant", on_delete=models.PROTECT)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL
    )
    action = models.CharField(max_length=80)
    entity_type = models.CharField(max_length=100)
    entity_id = models.CharField(max_length=64)
    changes = models.JSONField(default=dict, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["tenant", "entity_type", "entity_id"]),
            models.Index(fields=["tenant", "-created_at"]),
        ]


def record_audit(*, tenant, actor, action, instance, changes=None, request=None):
    return AuditLog.objects.create(
        tenant=tenant,
        actor=actor if getattr(actor, "is_authenticated", False) else None,
        action=action,
        entity_type=instance._meta.label,
        entity_id=str(instance.pk),
        changes=changes or {},
        ip_address=request.META.get("REMOTE_ADDR") if request else None,
    )


class PlatformLog(models.Model):
    """What Yagona's own admins did: sign-ins, centre and plan changes, work inside a centre."""

    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL
    )
    # Kept as text too: the row stays readable after the account is gone.
    actor_label = models.CharField(max_length=254, blank=True)
    action = models.CharField(max_length=60, db_index=True)
    tenant = models.ForeignKey(
        "tenants.Tenant", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    target = models.CharField(max_length=255, blank=True)
    changes = models.JSONField(default=dict, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=300, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]


def client_ip(request):
    """The same address the throttles see: X-Forwarded-For only as far as NUM_PROXIES allows."""
    from django.core.exceptions import ValidationError
    from django.core.validators import validate_ipv46_address
    from rest_framework.throttling import BaseThrottle

    if request is None:
        return None
    ip = (BaseThrottle().get_ident(request) or "").strip()
    try:
        validate_ipv46_address(ip)
    except ValidationError:
        return None
    return ip


def record_platform(*, actor, action, request=None, tenant=None, target="", changes=None):
    return PlatformLog.objects.create(
        actor=actor,
        actor_label=(actor.email or actor.phone or "")[:254] if actor else "",
        action=action,
        tenant=tenant,
        target=str(target or (tenant.name if tenant else ""))[:255],
        changes=changes or {},
        ip_address=client_ip(request),
        user_agent=(request.META.get("HTTP_USER_AGENT", "") if request else "")[:300],
    )
