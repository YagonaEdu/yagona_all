import re
import uuid

from .logging import request_id_context

REQUEST_ID_RE = re.compile(r"[A-Za-z0-9._-]{8,64}")


class RequestIDMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        # A client-sent id goes into logs: accept only a short plain token (no log forging).
        incoming = request.headers.get("X-Request-ID", "")
        request.request_id = incoming if REQUEST_ID_RE.fullmatch(incoming) else uuid.uuid4().hex
        token = request_id_context.set(request.request_id)
        try:
            response = self.get_response(request)
            response["X-Request-ID"] = request.request_id
            return response
        finally:
            request_id_context.reset(token)


class TenantMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        from tenants.models import Tenant

        request.tenant = None
        request.tenant_id = request.headers.get("X-Tenant-ID")
        if request.tenant_id:
            try:
                # A malformed header is "no tenant" (403 later), not a 500 from the UUID lookup.
                tenant_uuid = uuid.UUID(str(request.tenant_id))
            except (ValueError, TypeError, AttributeError):
                tenant_uuid = None
            if tenant_uuid is not None:
                # Resolve regardless of is_active so membership can be checked
                # before any license/suspension disclosure (see HasActiveTenantLicense).
                request.tenant = Tenant.objects.filter(id=tenant_uuid).first()
        return self.get_response(request)
