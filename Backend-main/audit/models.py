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
