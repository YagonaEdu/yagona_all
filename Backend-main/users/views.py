from django.conf import settings
from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.settings import api_settings as jwt_settings
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenRefreshView as BaseTokenRefreshView

from audit.models import record_platform
from tenants.models import Membership

from .photos import remove_photo, replace_photo
from .serializers import (
    ChangePasswordSerializer,
    LogoutSerializer,
    MembershipSerializer,
    TokenSerializer,
    UserProfileUpdateSerializer,
    UserSerializer,
)
from .throttles import (
    LoginIdentifierThrottle,
    LoginIPThrottle,
    RefreshIPThrottle,
    SensitiveThrottle,
)

WEB_CLIENT_HEADER = "HTTP_X_YAGONA_CLIENT"


def _is_web_client(request):
    """The web app marks its auth calls; the mobile app does not (refresh stays in the body)."""
    return request.META.get(WEB_CLIENT_HEADER, "").strip().lower() == "web"


def _set_refresh_cookie(response, refresh):
    response.set_cookie(
        settings.REFRESH_COOKIE_NAME,
        str(refresh),
        max_age=int(jwt_settings.REFRESH_TOKEN_LIFETIME.total_seconds()),
        path=settings.REFRESH_COOKIE_PATH,
        domain=settings.REFRESH_COOKIE_DOMAIN,
        secure=settings.REFRESH_COOKIE_SECURE,
        httponly=True,
        samesite=settings.REFRESH_COOKIE_SAMESITE,
    )


def _delete_refresh_cookie(response):
    response.delete_cookie(
        settings.REFRESH_COOKIE_NAME,
        path=settings.REFRESH_COOKIE_PATH,
        domain=settings.REFRESH_COOKIE_DOMAIN,
        samesite=settings.REFRESH_COOKIE_SAMESITE,
    )


def _refresh_from_request(request):
    """Return (refresh, from_cookie). A cookie-borne refresh needs the custom header: a
    cross-site form cannot send it, so it works as the CSRF check for SameSite=Lax."""
    body = request.data.get("refresh") if hasattr(request.data, "get") else None
    if body:
        return body, False
    cookie = request.COOKIES.get(settings.REFRESH_COOKIE_NAME)
    if not cookie:
        return None, False
    if not _is_web_client(request):
        raise PermissionDenied("Недопустимый запрос.")
    return cookie, True


class TokenView(generics.GenericAPIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    serializer_class = TokenSerializer
    throttle_classes = [LoginIPThrottle, LoginIdentifierThrottle]

    def post(self, request):
        serializer = TokenSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        if not _is_web_client(request):
            return Response(data)
        refresh = data.pop("refresh")
        response = Response(data)
        _set_refresh_cookie(response, refresh)
        return response


class TokenRefreshView(BaseTokenRefreshView):
    throttle_classes = [RefreshIPThrottle]

    def post(self, request, *args, **kwargs):
        web = _is_web_client(request)
        refresh, from_cookie = _refresh_from_request(request)
        data = {"refresh": refresh} if refresh else request.data
        serializer = self.get_serializer(data=data)
        try:
            try:
                serializer.is_valid(raise_exception=True)
            except TokenError as exc:
                raise InvalidToken(exc.args[0]) from exc
        except APIException as exc:
            response = self.handle_exception(exc)
            if from_cookie:
                _delete_refresh_cookie(response)
            return response
        result = dict(serializer.validated_data)
        if not web:
            return Response(result, status=status.HTTP_200_OK)
        rotated = result.pop("refresh", None) or refresh
        response = Response(result, status=status.HTTP_200_OK)
        if rotated:
            _set_refresh_cookie(response, rotated)
        return response


class LogoutView(generics.GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = LogoutSerializer

    def post(self, request):
        web = _is_web_client(request)
        raw, _from_cookie = _refresh_from_request(request)
        if not raw:
            raise ValidationError({"refresh": "Обязательное поле."})
        error = None
        try:
            token = RefreshToken(raw)
            # Only your own session can be signed out.
            if str(token.get("user_id")) != str(request.user.pk):
                error = ValidationError({"refresh": "Недействительный токен."})
            else:
                token.blacklist()
        except TokenError:
            error = ValidationError({"refresh": "Недействительный токен."})
        if error is not None:
            response = self.handle_exception(error)
        else:
            response = Response(status=status.HTTP_204_NO_CONTENT)
        if web:
            _delete_refresh_cookie(response)
        return response


class MeView(generics.GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = UserSerializer

    def get(self, request):
        return Response(UserSerializer(request.user, context={"request": request}).data)

    def get_throttles(self):
        if self.request.method == "PATCH":
            return [SensitiveThrottle()]
        return super().get_throttles()

    def patch(self, request):
        serializer = UserProfileUpdateSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        if serializer.validated_data.get("avatar"):
            # Picking a preset avatar replaces the photo, so it is clear what others see.
            remove_photo(request.user)
        return Response(UserSerializer(request.user, context={"request": request}).data)


class MyPhotoView(generics.GenericAPIView):
    """Upload (multipart `file`) or delete the signed-in user's photo."""

    permission_classes = [IsAuthenticated]
    serializer_class = UserSerializer
    parser_classes = [MultiPartParser, FormParser]

    @extend_schema(
        request={
            "multipart/form-data": {
                "type": "object",
                "properties": {"file": {"type": "string", "format": "binary"}},
            }
        },
        responses=UserSerializer,
    )
    def post(self, request):
        upload = request.FILES.get("file")
        if upload is None:
            raise ValidationError({"file": "Выберите фото."})
        replace_photo(request.user, upload)
        return Response(UserSerializer(request.user, context={"request": request}).data)

    @extend_schema(request=None, responses=UserSerializer)
    def delete(self, request):
        remove_photo(request.user)
        return Response(UserSerializer(request.user, context={"request": request}).data)


class ChangePasswordView(generics.GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = ChangePasswordSerializer
    throttle_classes = [SensitiveThrottle]

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        if user.is_superuser:
            record_platform(actor=user, action="auth.password", request=request)
        data = {"detail": "Пароль обновлён."}
        if not _is_web_client(request):
            return Response(data)
        # Every session was just revoked, this one included: the web app goes on with a new one
        # instead of being thrown out to the sign-in page by its next request.
        refresh = RefreshToken.for_user(user)
        response = Response({**data, "access": str(refresh.access_token)})
        _set_refresh_cookie(response, refresh)
        return response


class MyTenantsView(generics.GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = MembershipSerializer

    def get(self, request):
        memberships = Membership.objects.filter(user=request.user, is_active=True).select_related(
            "tenant"
        )
        return Response(MembershipSerializer(memberships, many=True).data)
