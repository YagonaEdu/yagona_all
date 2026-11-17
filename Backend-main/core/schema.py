def postprocess_tenant_header(result, generator, request, public):
    excluded_prefixes = (
        "/api/v1/auth/",
        "/api/v1/me",
        "/api/v1/health/",
        "/api/v1/notifications/telegram/webhook",
        "/api/v1/payments/webhooks/",
    )
    parameter = {
        "in": "header",
        "name": "X-Tenant-ID",
        "schema": {"type": "string", "format": "uuid"},
        "required": True,
        "description": "Active learning center selected from /api/v1/me/tenants.",
    }
    for path, path_item in result.get("paths", {}).items():
        if not path.startswith("/api/v1/") or path.startswith(excluded_prefixes):
            continue
        for method, operation in path_item.items():
            if method.lower() not in {"get", "post", "put", "patch", "delete"}:
                continue
            operation.setdefault("parameters", []).append(parameter.copy())
    return result
