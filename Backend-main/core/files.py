"""Private file delivery via short-lived signed URLs.

Uploaded files are never linked by their storage path. Serializers emit
``/api/v1/files/<token>`` where the token is a signed (model, pk, field,
tenant) tuple, so the link works in <img>/<audio> tags (no auth header)
yet cannot be forged or reused after it expires.
"""

import mimetypes
import os
import re

from django.apps import apps
from django.core import signing
from django.http import FileResponse, Http404, HttpResponse, StreamingHttpResponse
from django.urls import reverse
from django.utils.http import content_disposition_header
from rest_framework.permissions import AllowAny
from rest_framework.views import APIView

FILE_URL_SALT = "core.files"
FILE_URL_MAX_AGE = 60 * 60
# Contracts and passports: links die sooner.
SENSITIVE_FILE_URL_MAX_AGE = 10 * 60
SENSITIVE_MODELS = {"tenants.TenantDocument"}

# Only these model fields can ever be served; anything else is a 404.
SIGNABLE_FIELDS = {
    ("homework.HomeworkAttachment", "file"),
    ("homework.SubmissionFile", "file"),
    ("users.User", "photo"),
    # Teaching materials and centre documents (contracts, passports) are never public media.
    ("assignments.TeachingMaterial", "file"),
    ("tenants.TenantDocument", "file"),
    # Shown on the settings page; /media/ itself is closed in production.
    ("tenants.Tenant", "logo"),
}

# Models without a tenant; every other signed file must be bound to one.
UNTENANTED_MODELS = {"users.User", "tenants.Tenant"}

RANGE_RE = re.compile(r"bytes=(\d*)-(\d*)$")
# A single 206 never buffers more than this; players simply ask for the next range.
MAX_RANGE_BYTES = 8 * 1024 * 1024
STREAM_CHUNK = 64 * 1024
# Shown in the browser; anything else (html, svg, ...) is forced to download.
INLINE_TYPES = ("image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf")


def signed_file_url(instance, field="file", request=None):
    file = getattr(instance, field, None)
    if not file:
        return None
    label = instance._meta.label
    if (label, field) not in SIGNABLE_FIELDS:
        raise ValueError(f"{label}.{field} is not registered for signed delivery.")
    token = signing.dumps(
        # Files of non-tenant models (a user's photo) carry an empty tenant.
        {
            "m": label,
            "pk": str(instance.pk),
            "f": field,
            "t": str(getattr(instance, "tenant_id", "") or ""),
        },
        salt=FILE_URL_SALT,
        compress=True,
    )
    path = reverse("signed-file", kwargs={"token": token})
    return request.build_absolute_uri(path) if request is not None else path


class SignedFileView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    schema = None

    def get(self, request, token):
        try:
            payload = signing.loads(token, salt=FILE_URL_SALT, max_age=FILE_URL_MAX_AGE)
            label, field = payload["m"], payload["f"]
            if label in SENSITIVE_MODELS:
                signing.loads(token, salt=FILE_URL_SALT, max_age=SENSITIVE_FILE_URL_MAX_AGE)
        except (signing.BadSignature, KeyError, TypeError):
            raise Http404 from None
        if (label, field) not in SIGNABLE_FIELDS:
            raise Http404
        model = apps.get_model(label)
        lookup = {"pk": payload["pk"]}
        if payload["t"]:
            lookup["tenant_id"] = payload["t"]
        elif label not in UNTENANTED_MODELS:
            raise Http404
        instance = model.objects.filter(**lookup).first()
        file = getattr(instance, field, None) if instance else None
        if not file:
            raise Http404
        name = getattr(instance, "original_name", "") or os.path.basename(file.name)
        content_type = mimetypes.guess_type(name)[0] or "application/octet-stream"
        try:
            size = file.size
            handle = file.open("rb")
        except (FileNotFoundError, OSError):
            raise Http404 from None
        return _ranged_response(handle, size, name, content_type, request)


def _harden(response, content_type, name):
    inline = content_type in INLINE_TYPES or content_type.startswith(("audio/", "video/"))
    # Same disposition (and filename) on 200 and 206; html/svg/... always download.
    response["Content-Disposition"] = content_disposition_header(not inline, name)
    response["X-Content-Type-Options"] = "nosniff"
    if not inline:
        # Chrome's PDF viewer refuses a sandboxed response, so only downloads get the sandbox.
        response["Content-Security-Policy"] = "sandbox; default-src 'none'"
    response["Accept-Ranges"] = "bytes"
    response["Cache-Control"] = "private, max-age=600"
    return response


def _stream(handle, remaining):
    try:
        while remaining > 0:
            chunk = handle.read(min(STREAM_CHUNK, remaining))
            if not chunk:
                break
            remaining -= len(chunk)
            yield chunk
    finally:
        handle.close()


def _ranged_response(handle, size, name, content_type, request):
    """Serve byte ranges: Safari will not play <audio> without 206 support."""
    match = RANGE_RE.match(request.headers.get("Range", ""))
    if not match or size == 0:
        response = FileResponse(handle, content_type=content_type, filename=name)
        return _harden(response, content_type, name)
    start_text, end_text = match.groups()
    if start_text:
        start = int(start_text)
        end = min(int(end_text), size - 1) if end_text else size - 1
    else:
        start = max(size - int(end_text or 0), 0)
        end = size - 1
    if start > end or start >= size:
        handle.close()
        response = HttpResponse(status=416)
        response["Content-Range"] = f"bytes */{size}"
        return response
    end = min(end, start + MAX_RANGE_BYTES - 1)
    handle.seek(start)
    response = StreamingHttpResponse(
        _stream(handle, end - start + 1), status=206, content_type=content_type
    )
    # Closed even if the client never reads the body (HEAD, disconnect).
    response._resource_closers.append(handle.close)
    response["Content-Range"] = f"bytes {start}-{end}/{size}"
    response["Content-Length"] = str(end - start + 1)
    return _harden(response, content_type, name)
