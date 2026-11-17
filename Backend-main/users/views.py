from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenRefreshView as BaseTokenRefreshView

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
from .throttles import LoginIdentifierThrottle, LoginIPThrottle, RefreshIPThrottle


class TokenView(generics.GenericAPIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    serializer_class = TokenSerializer
    throttle_classes = [LoginIPThrottle, LoginIdentifierThrottle]

    def post(self, request):
        serializer = TokenSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        return Response(serializer.validated_data)


class TokenRefreshView(BaseTokenRefreshView):
    throttle_classes = [RefreshIPThrottle]


class LogoutView(generics.GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = LogoutSerializer

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            token = RefreshToken(serializer.validated_data["refresh"])
        except TokenError:
            raise ValidationError({"refresh": "Недействительный токен."}) from None
        # Only your own session can be signed out.
        if str(token.get("user_id")) != str(request.user.pk):
            raise ValidationError({"refresh": "Недействительный токен."})
        token.blacklist()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(generics.GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = UserSerializer

    def get(self, request):
        return Response(UserSerializer(request.user, context={"request": request}).data)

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

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response({"detail": "Пароль обновлён."})


class MyTenantsView(generics.GenericAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = MembershipSerializer

    def get(self, request):
        memberships = Membership.objects.filter(user=request.user, is_active=True).select_related(
            "tenant"
        )
        return Response(MembershipSerializer(memberships, many=True).data)
