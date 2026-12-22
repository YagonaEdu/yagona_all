import os

from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa: F403

# The key signs JWTs and file links: refuse the defaults, the .env.example placeholder
# and anything short enough to guess.
_WEAK_KEYS = ("unsafe-local-development-key", "change-me", "replace-with")
if len(SECRET_KEY) < 50 or SECRET_KEY.startswith(_WEAK_KEYS):  # noqa: F405
    raise ImproperlyConfigured(
        "DJANGO_SECRET_KEY must be a random value of at least 50 characters "
        '(python -c "import secrets; print(secrets.token_urlsafe(64))").'
    )

# API schema and Swagger UI only for signed-in platform admins in production.
SPECTACULAR_SETTINGS = {  # noqa: F405
    **SPECTACULAR_SETTINGS,  # noqa: F405
    "SERVE_PERMISSIONS": ["rest_framework.permissions.IsAdminUser"],
}


def _env_list(name):
    return [item.strip() for item in os.getenv(name, "").split(",") if item.strip()]


# Fail at start-up instead of silently running with local defaults.
ALLOWED_HOSTS = _env_list("DJANGO_ALLOWED_HOSTS")
if not ALLOWED_HOSTS:
    raise ImproperlyConfigured("DJANGO_ALLOWED_HOSTS must list the API host names.")
CORS_ALLOWED_ORIGINS = _env_list("CORS_ALLOWED_ORIGINS")
CSRF_TRUSTED_ORIGINS = _env_list("CSRF_TRUSTED_ORIGINS")
if not os.getenv("REDIS_URL"):
    raise ImproperlyConfigured(
        "REDIS_URL is required: sign-in throttles must be shared by workers."
    )

# Behind nginx: without the hop count every user shares nginx's IP and one login throttle.
REST_FRAMEWORK = {  # noqa: F405
    **REST_FRAMEWORK,  # noqa: F405
    "NUM_PROXIES": int(os.getenv("NUM_PROXIES", "1")),
}

# Tasks always go through the broker in production, whatever a stray env var says.
CELERY_TASK_ALWAYS_EAGER = False

DATABASES["default"]["CONN_MAX_AGE"] = int(os.getenv("DB_CONN_MAX_AGE", "60"))  # noqa: F405
if os.getenv("DB_SSLMODE"):
    DATABASES["default"].setdefault("OPTIONS", {})["sslmode"] = os.environ["DB_SSLMODE"]  # noqa: F405

DATA_UPLOAD_MAX_MEMORY_SIZE = 5 * 1024 * 1024
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"

DEBUG = False
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_SSL_REDIRECT = True
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
REFRESH_COOKIE_SECURE = True
CORS_ALLOW_CREDENTIALS = True
SECURE_HSTS_SECONDS = int(os.getenv("SECURE_HSTS_SECONDS", "31536000"))
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"

# Seed commands create demo accounts with known passwords.
DEMO_SEED_ALLOWED = False

# Django admin path. Use a random, unguessable path in production (see .env.production.example).
ADMIN_URL = os.getenv("ADMIN_URL", "admin/").strip().strip("/") + "/"
