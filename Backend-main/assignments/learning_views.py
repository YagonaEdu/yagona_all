from rest_framework import status
from rest_framework.decorators import action
from rest_framework.response import Response

from core.viewsets import TenantModelViewSet
from tenants.models import Membership

from .learning_serializers import TeachingMaterialListSerializer, TeachingMaterialSerializer
from .learning_services import ensure_teacher_owns, publish_material
from .models import TeachingMaterial
from .services import ensure_teacher_group as assignment_ensure_teacher_group
from .services import is_student, student_content_q

TEACHER_WRITE = [
    Membership.Role.OWNER,
    Membership.Role.ADMIN,
    Membership.Role.TEACHER,
]
TEACHER_READ = TEACHER_WRITE
# Teaching materials and drafts are not for the accountant (least privilege).
MATERIAL_ROLES = [*TEACHER_WRITE, Membership.Role.STUDENT]


def _teacher_queryset(queryset, request, teacher_field="teacher"):
    membership = getattr(request, "membership", None)
    if membership and membership.role == Membership.Role.TEACHER:
        return queryset.filter(**{teacher_field: membership})
    if is_student(request):
        # Students read only published content addressed to their groups/courses.
        return queryset.filter(student_content_q(request), status="published")
    return queryset


class TeachingMaterialViewSet(TenantModelViewSet):
    queryset = TeachingMaterial.objects.all()
    serializer_class = TeachingMaterialSerializer
    filterset_fields = ["group", "course", "material_type", "status", "is_published"]
    search_fields = ["title", "description", "topic"]
    ordering_fields = ["created_at", "title"]
    allowed_roles = MATERIAL_ROLES
    role_permissions = {
        "create": TEACHER_WRITE,
        "update": TEACHER_WRITE,
        "partial_update": TEACHER_WRITE,
        "destroy": TEACHER_WRITE,
        "publish": TEACHER_WRITE,
        "archive": TEACHER_WRITE,
        "duplicate": TEACHER_WRITE,
    }

    def get_serializer_class(self):
        if self.action == "list":
            return TeachingMaterialListSerializer
        return TeachingMaterialSerializer

    def get_queryset(self):
        queryset = TeachingMaterial.objects.filter(tenant=self.request.tenant).select_related(
            "group", "course", "teacher"
        )
        return _teacher_queryset(queryset, self.request)

    def perform_create(self, serializer):
        membership = self.request.membership
        group = serializer.validated_data.get("group")
        if group:
            assignment_ensure_teacher_group(membership, group)
        serializer.save(tenant=self.request.tenant, teacher=membership)

    def perform_update(self, serializer):
        membership = self.request.membership
        group = serializer.validated_data.get("group", self.get_object().group)
        if group:
            assignment_ensure_teacher_group(membership, group)
        ensure_teacher_owns(membership=membership, teacher_id=self.get_object().teacher_id)
        serializer.save()

    def perform_destroy(self, instance):
        ensure_teacher_owns(membership=self.request.membership, teacher_id=instance.teacher_id)
        if instance.status == TeachingMaterial.Status.PUBLISHED:
            instance.status = TeachingMaterial.Status.ARCHIVED
            instance.save(update_fields=["status", "is_published", "updated_at"])
            return
        instance.delete()

    @action(detail=True, methods=["post"])
    def publish(self, request, pk=None):
        material = self.get_object()
        ensure_teacher_owns(membership=request.membership, teacher_id=material.teacher_id)
        publish_material(material=material, actor=request.user)
        return Response(TeachingMaterialSerializer(material, context={"request": request}).data)

    @action(detail=True, methods=["post"])
    def archive(self, request, pk=None):
        material = self.get_object()
        ensure_teacher_owns(membership=request.membership, teacher_id=material.teacher_id)
        material.status = TeachingMaterial.Status.ARCHIVED
        material.save(update_fields=["status", "is_published", "updated_at"])
        return Response(TeachingMaterialSerializer(material, context={"request": request}).data)

    @action(detail=True, methods=["post"])
    def duplicate(self, request, pk=None):
        source = self.get_object()
        ensure_teacher_owns(membership=request.membership, teacher_id=source.teacher_id)
        copy = TeachingMaterial.objects.create(
            tenant=source.tenant,
            teacher=request.membership,
            group=source.group,
            course=source.course,
            title=f"{source.title} (копия)",
            description=source.description,
            material_type=source.material_type,
            link=source.link,
            text_content=source.text_content,
            topic=source.topic,
            level=source.level,
            author=source.author,
            status=TeachingMaterial.Status.DRAFT,
        )
        if source.file:
            copy.file.save(source.file.name.split("/")[-1], source.file, save=True)
        return Response(
            TeachingMaterialSerializer(copy, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )
