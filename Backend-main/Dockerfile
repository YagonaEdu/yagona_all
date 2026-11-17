# syntax=docker/dockerfile:1
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    DJANGO_SETTINGS_MODULE=edu.settings.production \
    WEB_CONCURRENCY=3

WORKDIR /app

RUN groupadd --system --gid 10001 app \
 && useradd --system --uid 10001 --gid app --home-dir /app --shell /usr/sbin/nologin app

# psycopg[binary] and argon2-cffi ship manylinux wheels: no compiler needed.
COPY requirements.txt .
RUN pip install -r requirements.txt

# Code stays root-owned (read-only for the app user); only data dirs are writable.
COPY . .
RUN mkdir -p /app/staticfiles /app/media \
 && chown app:app /app/staticfiles /app/media

USER app
EXPOSE 8000

# Workers come from WEB_CONCURRENCY. nginx buffers bodies, so slow clients do not hold workers.
CMD ["gunicorn", "edu.wsgi:application", \
     "--bind", "0.0.0.0:8000", \
     "--timeout", "60", \
     "--graceful-timeout", "30", \
     "--max-requests", "1000", \
     "--max-requests-jitter", "100", \
     "--access-logfile", "-", \
     "--error-logfile", "-"]
