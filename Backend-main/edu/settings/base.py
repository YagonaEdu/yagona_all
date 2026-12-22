import os
from datetime import timedelta
from pathlib import Path

import dj_database_url
from corsheaders.defaults import default_headers
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent.parent
load_dotenv(BASE_DIR / ".env")

SECRET_KEY = os.getenv(
    "DJANGO_SECRET_KEY",
    "unsafe-local-development-key-change-before-production-2026",
)
DEBUG = False
ALLOWED_HOSTS = [host for host in os.getenv("DJANGO_ALLOWED_HOSTS", "").split(",") if host]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "django_filters",
    "rest_framework",
    "rest_framework_simplejwt.token_blacklist",
    "drf_spectacular",
    "core",
    "users",
    "tenants",
    "audit",
    "crm",
    "students",
    "academics",
    "scheduling",
    "attendance",
    "billing",
    "notifications",
    "analytics",
    "assignments",
    "homework",
    "vocab",
    "mathlab",
    "ai",
    "selftests",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "core.middleware.RequestIDMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "core.middleware.TenantMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "edu.urls"
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    }
]
WSGI_APPLICATION = "edu.wsgi.application"
ASGI_APPLICATION = "edu.asgi.application"

DATABASES = {
    "default": dj_database_url.parse(
        os.getenv("DATABASE_URL", "sqlite:///db.sqlite3"),
        conn_max_age=60,
        conn_health_checks=True,
    )
}

AUTH_USER_MODEL = "users.User"
AUTHENTICATION_BACKENDS = [
    "users.backends.IdentifierBackend",
    "django.contrib.auth.backends.ModelBackend",
]
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
]

LANGUAGE_CODE = "ru"
TIME_ZONE = "Asia/Tashkent"
USE_I18N = True
USE_TZ = True
STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "media/"
MEDIA_ROOT = BASE_DIR / "media"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_FILTER_BACKENDS": [
        "django_filters.rest_framework.DjangoFilterBackend",
        "rest_framework.filters.SearchFilter",
        "rest_framework.filters.OrderingFilter",
    ],
    "DEFAULT_PAGINATION_CLASS": "core.pagination.StandardPagination",
    "PAGE_SIZE": 25,
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "EXCEPTION_HANDLER": "core.exceptions.api_exception_handler",
    "COERCE_DECIMAL_TO_STRING": True,
    # Proxies in front of the app (nginx = 1). Without it a client picks its own throttle
    # bucket by sending any X-Forwarded-For value.
    "NUM_PROXIES": int(os.getenv("NUM_PROXIES", "0")),
    # Sign-in brute-force limits (users/throttles.py); counted in the default cache.
    "DEFAULT_THROTTLE_RATES": {
        "login": os.getenv("LOGIN_RATE", "20/min"),
        "login_identifier": os.getenv("LOGIN_IDENTIFIER_RATE", "10/min"),
        "token_refresh": os.getenv("TOKEN_REFRESH_RATE", "60/min"),
        # Calls to the language model, per user (ai/views.py AIThrottle).
        "ai": os.getenv("AI_RATE", "30/min"),
        "batch": os.getenv("BATCH_RATE", "240/min"),
        "sensitive": os.getenv("SENSITIVE_RATE", "20/min"),
    },
}
SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=15),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "UPDATE_LAST_LOGIN": True,
    # Invalidate access/refresh after password change by embedding md5(user.password).
    # Enabling this rejects any token missing the claim (including pre-rollout tokens).
    "CHECK_REVOKE_TOKEN": True,
    "REVOKE_TOKEN_CLAIM": "hash_password",
}
SPECTACULAR_SETTINGS = {
    "TITLE": "EdTechOS API",
    "DESCRIPTION": "Multi-tenant API for learning center operations.",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "POSTPROCESSING_HOOKS": [
        "drf_spectacular.hooks.postprocess_schema_enums",
        "core.schema.postprocess_tenant_header",
    ],
    "ENUM_NAME_OVERRIDES": {
        "StudentStatusEnum": "students.models.Student.Status",
        "GroupStatusEnum": "academics.models.Group.Status",
        "EnrollmentStatusEnum": "academics.models.Enrollment.Status",
        "LessonStatusEnum": "scheduling.models.Lesson.Status",
        "AttendanceStatusEnum": "attendance.models.Attendance.Status",
        "SubscriptionStatusEnum": "billing.models.StudentSubscription.Status",
        "InvoiceStatusEnum": "billing.models.Invoice.Status",
        "PaymentStatusEnum": "billing.models.Payment.Status",
        "OutboxStatusEnum": "notifications.models.NotificationOutbox.Status",
        "HomeworkSubmissionStatusEnum": "homework.models.HomeworkSubmission.Status",
        "VocabAttemptStatusEnum": "vocab.models.VocabAttempt.Status",
        "VocabQuestionTypeEnum": "vocab.models.VocabAnswer.QuestionType",
        "VocabResultStatusEnum": ["not_started", "in_progress", "done"],
        "BillingCycleEnum": "tenants.models.Tenant.BillingCycle",
        "LearningContentStatusEnum": "assignments.models.TeachingMaterial.Status",
    },
}
CORS_ALLOWED_ORIGINS = [
    origin
    for origin in os.getenv(
        "CORS_ALLOWED_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173,http://localhost:5175,http://127.0.0.1:5175",
    ).split(",")
    if origin
]
CORS_ALLOW_HEADERS = (*default_headers, "x-tenant-id", "x-yagona-client")
# The web app keeps its refresh token in an httpOnly cookie, so credentialed requests are needed.
# Origins stay a whitelist (CORS_ALLOW_ALL_ORIGINS must never be turned on).
CORS_ALLOW_CREDENTIALS = True

# Refresh-token cookie for the web app (requests with `X-Yagona-Client: web`).
# Secure is off here (plain http in dev/tests) and forced on in production.
REFRESH_COOKIE_NAME = "yagona_refresh"
REFRESH_COOKIE_PATH = "/api/v1/auth/"
REFRESH_COOKIE_SAMESITE = "Lax"
REFRESH_COOKIE_SECURE = False
REFRESH_COOKIE_DOMAIN = os.getenv("REFRESH_COOKIE_DOMAIN") or None

CELERY_BROKER_URL = os.getenv("CELERY_BROKER_URL", "redis://localhost:6379/0")
CELERY_RESULT_BACKEND = os.getenv("CELERY_RESULT_BACKEND", CELERY_BROKER_URL)
CELERY_TASK_ALWAYS_EAGER = os.getenv("CELERY_TASK_ALWAYS_EAGER", "false").lower() == "true"
CELERY_TASK_EAGER_PROPAGATES = True
CELERY_TASK_SERIALIZER = "json"
CELERY_RESULT_SERIALIZER = "json"
CELERY_ACCEPT_CONTENT = ["json"]
CELERY_RESULT_EXPIRES = 3600
CELERY_TASK_ACKS_LATE = True
CELERY_TASK_TIME_LIMIT = 300

# Throttle counters must be shared by all workers: Redis when configured, else in-process.
REDIS_URL = os.getenv("REDIS_URL", "")
if REDIS_URL:
    CACHES = {
        "default": {"BACKEND": "django.core.cache.backends.redis.RedisCache", "LOCATION": REDIS_URL}
    }
TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
TELEGRAM_WEBHOOK_SECRET = os.getenv("TELEGRAM_WEBHOOK_SECRET", "")
FCM_SERVER_KEY = os.getenv("FCM_SERVER_KEY", "")
FIREBASE_CREDENTIALS_PATH = os.getenv("FIREBASE_CREDENTIALS_PATH", "")
PAYMENT_WEBHOOK_SECRET = os.getenv("PAYMENT_WEBHOOK_SECRET", "")

# Yagona AI (ai/providers.py). Empty AI_API_KEY = demo mode: prepared answers marked demo.
AI_PROVIDER = os.getenv("AI_PROVIDER", "gemini")  # gemini | openai (any OpenAI-compatible API)
AI_API_KEY = os.getenv("AI_API_KEY", "")
AI_MODEL = os.getenv("AI_MODEL", "")  # empty: gemini-3.5-flash-lite / gpt-4o-mini
AI_BASE_URL = os.getenv("AI_BASE_URL", "")  # optional, for OpenAI-compatible providers
AI_TIMEOUT = float(os.getenv("AI_TIMEOUT", "25"))  # seconds per attempt
# Models tried in order when the main one times out, is overloaded or out of quota
# (comma-separated; "" = off).
AI_FALLBACK_MODEL = os.getenv("AI_FALLBACK_MODEL")
# The same notebook photo + task within this time reuses the answer (saves quota).
AI_CACHE_SECONDS = int(os.getenv("AI_CACHE_SECONDS", "86400"))
# On network/provider failure answer with the demo result (marked demo) instead of 503.
AI_FALLBACK_TO_DEMO = os.getenv("AI_FALLBACK_TO_DEMO", "false").lower() == "true"

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "verbose": {
            "format": "{asctime} {levelname} {name} request_id={request_id} {message}",
            "style": "{",
        },
    },
    "filters": {"request_id": {"()": "core.logging.RequestIDFilter"}},
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "verbose",
            "filters": ["request_id"],
        },
    },
    "root": {"handlers": ["console"], "level": os.getenv("LOG_LEVEL", "INFO")},
    "loggers": {
        "django.server": {
            "handlers": ["console"],
            "level": "INFO",
            "propagate": False,
        },
        "users.auth": {
            "handlers": ["console"],
            "level": "INFO",
            "propagate": False,
        },
    },
}
