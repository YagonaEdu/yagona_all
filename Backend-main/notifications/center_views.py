from django.db.models import Count, Q
from django.utils import timezone
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.permissions import HasActiveTenantLicense, TenantMemberPermission
from core.viewsets import TenantReadOnlyModelViewSet
from students.services import linked_student
from tenants.models import Membership

from .models import CenterNotification, CenterNotificationRecipient, DeviceToken
from .serializers import (
    CenterNotificationInboxSerializer,
    CenterNotificationSendSerializer,
    CenterNotificationSentDetailSerializer,
    CenterNotificationSentSerializer,
    DeviceTokenSerializer,
)
from .services.send import send_center_notification

SEND_ROLES = [Membership.Role.OWNER, Membership.Role.ADMIN, Membership.Role.TEACHER]
STUDENT_ROLES = [Membership.Role.STUDENT]


def _require_roles(request, roles):
    membership = getattr(request, "membership", None)
    if membership is None or membership.role not in roles:
        raise PermissionDenied("You do not have permission to perform this action.")


class NotificationReadOneView(APIView):
    permission_classes = [IsAuthenticated, TenantMemberPermission, HasActiveTenantLicense]

    @extend_schema(request=None, responses=CenterNotificationInboxSerializer)
    def post(self, request, notification_id):
        _require_roles(request, STUDENT_ROLES)
        recipient = (
            CenterNotificationRecipient.objects.filter(
                tenant=request.tenant,
                user=request.user,
                notification_id=notification_id,
            )
            .select_related("notification")
            .first()
        )
        if recipient is None:
            raise NotFound()
        if not recipient.read_at:
            recipient.read_at = timezone.now()
            recipient.save(update_fields=["read_at", "updated_at"])
        return Response(CenterNotificationInboxSerializer(recipient).data)


class CenterNotificationInboxViewSet(
    mixins.ListModelMixin,
    viewsets.GenericViewSet,
):
    permission_classes = [IsAuthenticated, TenantMemberPermission, HasActiveTenantLicense]
    serializer_class = CenterNotificationInboxSerializer
    http_method_names = ["get", "head", "options"]

    def list(self, request, *args, **kwargs):
        _require_roles(request, STUDENT_ROLES)
        return super().list(request, *args, **kwargs)

    def get_queryset(self):
        if linked_student(self.request) is None:
            return CenterNotificationRecipient.objects.none()
        queryset = (
            CenterNotificationRecipient.objects.filter(
                tenant=self.request.tenant,
                user=self.request.user,
            )
            .select_related("notification")
            .order_by("-created_at")
        )
        unread = self.request.query_params.get("unread")
        if unread in {"1", "true", "True"}:
            queryset = queryset.filter(read_at__isnull=True)
        category = self.request.query_params.get("category")
        if category:
            queryset = queryset.filter(notification__category=category)
        return queryset


class NotificationReadAllView(APIView):
    permission_classes = [IsAuthenticated, TenantMemberPermission, HasActiveTenantLicense]

    @extend_schema(
        request=None,
        responses=inline_serializer("NotificationReadAll", {"updated": serializers.IntegerField()}),
    )
    def post(self, request):
        _require_roles(request, STUDENT_ROLES)
        if linked_student(request) is None:
            raise PermissionDenied("Student access required.")
        updated = CenterNotificationRecipient.objects.filter(
            tenant=request.tenant,
            user=request.user,
            read_at__isnull=True,
        ).update(read_at=timezone.now(), updated_at=timezone.now())
        return Response({"updated": updated})


class NotificationUnreadCountView(APIView):
    permission_classes = [IsAuthenticated, TenantMemberPermission, HasActiveTenantLicense]

    @extend_schema(
        responses=inline_serializer(
            "NotificationUnreadCount", {"count": serializers.IntegerField()}
        )
    )
    def get(self, request):
        _require_roles(request, STUDENT_ROLES)
        if linked_student(request) is None:
            return Response({"count": 0})
        count = CenterNotificationRecipient.objects.filter(
            tenant=request.tenant,
            user=request.user,
            read_at__isnull=True,
        ).count()
        return Response({"count": count})


class NotificationSendView(APIView):
    permission_classes = [IsAuthenticated, TenantMemberPermission, HasActiveTenantLicense]

    @extend_schema(
        request=CenterNotificationSendSerializer,
        responses={201: CenterNotificationSentSerializer},
    )
    def post(self, request):
        _require_roles(request, SEND_ROLES)
        serializer = CenterNotificationSendSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        membership = request.membership
        if membership.role == Membership.Role.TEACHER:
            recipient_type = data.get("recipient_type")
            if recipient_type not in {
                CenterNotification.RecipientType.GROUP,
                CenterNotification.RecipientType.STUDENTS,
            }:
                raise PermissionDenied("Teachers can only notify their groups or students.")
            group_id = data.get("group_id")
            if recipient_type == CenterNotification.RecipientType.GROUP:
                from academics.models import Group

                group = Group.objects.filter(tenant=request.tenant, id=group_id).first()
                if group is None or group.teacher_id != membership.id:
                    raise PermissionDenied("You can only notify your own groups.")
            if recipient_type == CenterNotification.RecipientType.STUDENTS:
                from academics.models import Enrollment

                student_ids = data.get("student_ids") or []
                allowed = set(
                    Enrollment.objects.filter(
                        tenant=request.tenant,
                        group__teacher=membership,
                        status=Enrollment.Status.ACTIVE,
                        student_id__in=student_ids,
                    ).values_list("student_id", flat=True)
                )
                if len(allowed) != len(set(student_ids)):
                    raise PermissionDenied("Some students are not in your groups.")
        metadata = data.get("metadata") or {}
        metadata.setdefault(
            "route", data.get("category") or CenterNotification.Category.ANNOUNCEMENT
        )
        notification = send_center_notification(
            tenant=request.tenant,
            created_by=request.user,
            title=data["title"],
            message=data["message"],
            category=data.get("category") or CenterNotification.Category.ANNOUNCEMENT,
            priority=data.get("priority") or CenterNotification.Priority.NORMAL,
            recipient_type=data["recipient_type"],
            send_push=data.get("send_push", False),
            student_ids=data.get("student_ids"),
            group_id=data.get("group_id"),
            course_id=data.get("course_id"),
            metadata=metadata,
        )
        notification = (
            CenterNotification.objects.filter(id=notification.id)
            .select_related("created_by", "group", "course")
            .annotate(
                read_count=Count("recipients", filter=Q(recipients__read_at__isnull=False)),
                unread_count=Count("recipients", filter=Q(recipients__read_at__isnull=True)),
                push_sent_count=Count(
                    "recipients", filter=Q(recipients__push_sent_at__isnull=False)
                ),
                push_failed_count=Count(
                    "recipients", filter=Q(recipients__push_failed_at__isnull=False)
                ),
            )
            .first()
        )
        payload = CenterNotificationSentSerializer(notification).data
        return Response(payload, status=status.HTTP_201_CREATED)


class CenterNotificationSentViewSet(TenantReadOnlyModelViewSet):
    serializer_class = CenterNotificationSentSerializer
    http_method_names = ["get", "head", "options"]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        membership = request.membership
        if membership.role not in SEND_ROLES:
            raise PermissionDenied("You do not have permission to perform this action.")

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):  # schema generation
            return CenterNotification.objects.none()
        queryset = (
            CenterNotification.objects.filter(tenant=self.request.tenant)
            .select_related("created_by", "group", "course")
            .annotate(
                read_count=Count("recipients", filter=Q(recipients__read_at__isnull=False)),
                unread_count=Count("recipients", filter=Q(recipients__read_at__isnull=True)),
                push_sent_count=Count(
                    "recipients", filter=Q(recipients__push_sent_at__isnull=False)
                ),
                push_failed_count=Count(
                    "recipients", filter=Q(recipients__push_failed_at__isnull=False)
                ),
            )
            .order_by("-created_at")
        )
        membership = self.request.membership
        if membership.role == Membership.Role.TEACHER:
            queryset = queryset.filter(created_by=self.request.user)
        return queryset

    def get_serializer_class(self):
        if self.action == "retrieve":
            return CenterNotificationSentDetailSerializer
        return CenterNotificationSentSerializer


class DeviceTokenViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    permission_classes = [IsAuthenticated]
    serializer_class = DeviceTokenSerializer
    http_method_names = ["get", "post", "delete", "head", "options"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):  # schema generation
            return DeviceToken.objects.none()
        return DeviceToken.objects.filter(user=self.request.user, is_active=True).order_by(
            "-updated_at"
        )

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        token = serializer.validated_data["token"]
        platform = serializer.validated_data["platform"]
        DeviceToken.objects.filter(token=token).exclude(user=request.user).update(is_active=False)
        obj, _created = DeviceToken.objects.update_or_create(
            token=token,
            defaults={"user": request.user, "platform": platform, "is_active": True},
        )
        return Response(DeviceTokenSerializer(obj).data, status=status.HTTP_201_CREATED)

    def perform_destroy(self, instance):
        if instance.user_id != self.request.user.id:
            raise NotFound()
        instance.is_active = False
        instance.save(update_fields=["is_active", "updated_at"])
