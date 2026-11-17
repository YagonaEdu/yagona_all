from celery import shared_task

from tenants.models import Tenant

from .parent_report import weekly


@shared_task
def send_weekly_parent_reports(tenant_id=None, language=None):
    """Weekly AI report to parents (Telegram). Run by the scheduler, e.g. Saturdays 10:00."""
    tenants = Tenant.objects.filter(is_active=True)
    if tenant_id:
        tenants = tenants.filter(id=tenant_id)
    return {str(tenant.id): weekly(tenant, language=language) for tenant in tenants}
