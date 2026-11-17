from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import status
from rest_framework.exceptions import APIException, ValidationError
from rest_framework.views import exception_handler


class FeatureNotEnabled(APIException):
    """Tenant product feature is disabled for this education center."""

    status_code = status.HTTP_403_FORBIDDEN
    default_code = "feature_not_enabled"
    default_detail = "This feature is not enabled for this education center."

    def __init__(self, feature: str):
        self.feature = feature
        super().__init__(
            detail={
                "detail": self.default_detail,
                "feature": feature,
            },
            code=self.default_code,
        )


class LicenseExpired(APIException):
    """Education-center license is past licensed_until (local calendar day)."""

    status_code = status.HTTP_403_FORBIDDEN
    default_code = "license_expired"
    default_detail = "The education center license has expired."

    def __init__(self, *, license_status: str = "expired", licensed_until=None):
        detail = {
            "detail": self.default_detail,
            "license_status": license_status,
        }
        if licensed_until is not None:
            detail["licensed_until"] = (
                licensed_until.isoformat()
                if hasattr(licensed_until, "isoformat")
                else str(licensed_until)
            )
        super().__init__(detail=detail, code=self.default_code)


class TenantSuspended(APIException):
    """Education center is inactive / suspended (is_active=False)."""

    status_code = status.HTTP_403_FORBIDDEN
    default_code = "tenant_suspended"
    default_detail = "The education center is suspended."

    def __init__(self, *, license_status: str = "suspended"):
        super().__init__(
            detail={
                "detail": self.default_detail,
                "license_status": license_status,
            },
            code=self.default_code,
        )


def api_exception_handler(exc, context):
    # Bad query params (?starts_at_from=garbage, ?membership=x) raise Django's ValidationError
    # deep in the ORM; that is the client's mistake, so answer 400 instead of a 500.
    if isinstance(exc, DjangoValidationError):
        exc = ValidationError(exc.messages)
    response = exception_handler(exc, context)
    if response is None:
        return None

    request = context.get("request")
    code = getattr(exc, "default_code", "error")
    if isinstance(exc, APIException):
        codes = exc.get_codes()
        if isinstance(codes, str):
            code = codes

    details = response.data
    message = _humanize_api_error(details)
    if isinstance(details, dict) and "detail" in details:
        extra = {key: value for key, value in details.items() if key != "detail"}
        details = extra or None
    response.data = {
        "code": code,
        "message": message,
        "details": details,
        "request_id": getattr(request, "request_id", None),
    }
    return response


def _humanize_api_error(data):
    if isinstance(data, dict):
        if set(data.keys()) == {"detail"}:
            return str(data["detail"])
        messages = []
        for key, value in data.items():
            if key == "detail":
                messages.append(str(value))
                continue
            errors = value if isinstance(value, list | tuple) else [value]
            for item in errors:
                messages.append(str(item))
        if not messages:
            return "Ошибка запроса"
        return messages[0] if len(messages) == 1 else "; ".join(messages)
    if isinstance(data, list):
        return "; ".join(str(item) for item in data) or "Ошибка запроса"
    return str(data or "Ошибка запроса")
