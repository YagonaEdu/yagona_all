"""Several GET requests in one round trip.

A phone that reaches the server through a slow tunnel pays ~1 s per request,
and a student's home screen needs about twenty lists. The client sends their
paths here and gets every answer back at once.

Each path runs through the ordinary view, with the same user, the same tenant
header and the same permission checks, so nothing becomes visible that the
direct GET would not show. Only GET, only API paths, at most MAX_REQUESTS.
"""

import copy

from django.http import QueryDict
from django.urls import Resolver404, resolve
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.throttling import UserRateThrottle
from rest_framework.views import APIView

API_PREFIX = "/api/v1"
MAX_REQUESTS = 25


class BatchRequestSerializer(serializers.Serializer):
    requests = serializers.ListField(
        child=serializers.CharField(max_length=500), min_length=1, max_length=MAX_REQUESTS
    )

    def validate_requests(self, paths):
        for path in paths:
            plain = path.split("?", 1)[0]
            if not path.startswith("/") or "//" in plain or ".." in plain or "\\" in plain:
                raise serializers.ValidationError(f"Not an API path: {path}")
            if plain.rstrip("/") == "/batch":
                raise serializers.ValidationError("A batch cannot contain another batch.")
        return paths


def _sub_request(outer, path, query, user, auth):
    """A GET request for `path` that looks like the outer one in everything else."""
    request = copy.copy(outer)
    request.method = "GET"
    request.path = request.path_info = path
    request.META = {
        **outer.META,
        "REQUEST_METHOD": "GET",
        "PATH_INFO": path,
        "QUERY_STRING": query,
        "CONTENT_LENGTH": "0",
    }
    request.META.pop("CONTENT_TYPE", None)
    request.GET = QueryDict(query)
    request.POST = QueryDict()
    request.resolver_match = None
    # The user is already authenticated by this view: the inner views reuse it
    # instead of decoding the same token again.
    request._force_auth_user = user
    request._force_auth_token = auth
    return request


def _run(request, rel_path):
    path, _, query = rel_path.partition("?")
    full_path = API_PREFIX + path
    try:
        match = resolve(full_path)
    except Resolver404:
        return {"status": status.HTTP_404_NOT_FOUND, "data": {"detail": "Not found."}}
    sub = _sub_request(request._request, full_path, query, request.user, request.auth)
    response = match.func(sub, *match.args, **match.kwargs)
    data = getattr(response, "data", None)
    if data is None and response.status_code != status.HTTP_204_NO_CONTENT:
        # Files and other non-JSON answers stay on their own endpoints.
        return {"status": status.HTTP_400_BAD_REQUEST, "data": {"detail": "Not a JSON endpoint."}}
    return {"status": response.status_code, "data": data}


class BatchThrottle(UserRateThrottle):
    scope = "batch"

    def get_rate(self):
        return self.THROTTLE_RATES.get(self.scope) or "60/min"


class BatchView(APIView):
    throttle_classes = [BatchThrottle]

    @extend_schema(
        request=BatchRequestSerializer,
        responses=inline_serializer(
            "BatchResponse",
            fields={
                "responses": serializers.ListField(
                    child=inline_serializer(
                        "BatchItem",
                        fields={
                            "status": serializers.IntegerField(),
                            "data": serializers.JSONField(),
                        },
                    )
                )
            },
        ),
    )
    def post(self, request):
        serializer = BatchRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return Response(
            {"responses": [_run(request, path) for path in serializer.validated_data["requests"]]}
        )
