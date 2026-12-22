import os

import dj_database_url

from .base import *  # noqa: F403

DATABASES = {
    "default": dj_database_url.parse(
        os.getenv(
            "TEST_DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/edtech_os_test"
        )
    )
}
if os.getenv("TEST_USE_SQLITE", "false").lower() == "true":
    DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}}
# Tests sign JWTs with their own key, not whatever a local .env holds (HS256 wants 32+ bytes).
SECRET_KEY = "test-only-secret-key-long-enough-for-hs256-signing"
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
CELERY_TASK_ALWAYS_EAGER = True

# Many logins from one test client: keep sign-in throttles out of the way (tests set their own).
REST_FRAMEWORK = {  # noqa: F405
    **REST_FRAMEWORK,  # noqa: F405
    "DEFAULT_THROTTLE_RATES": {
        "login": "10000/min",
        "login_identifier": "10000/min",
        "token_refresh": "10000/min",
        "ai": "30/min",
        "batch": "10000/min",
        "sensitive": "10000/min",
    },
}

# Seed commands refuse to run without DEBUG; the test settings run them on purpose.
DEMO_SEED_WITHOUT_DEBUG = True

# Tests never reach a real model, whatever a local .env holds.
AI_PROVIDER = "gemini"
AI_API_KEY = ""
AI_MODEL = ""
AI_BASE_URL = ""
AI_FALLBACK_TO_DEMO = False
AI_FALLBACK_MODEL = ""
AI_CACHE_SECONDS = 0
AI_TIMEOUT = 25

