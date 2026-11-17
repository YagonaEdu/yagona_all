from rest_framework import serializers

from core.files import signed_file_url
from tenants.models import Membership

from .learning_services import validate_uploaded_material_file
from .models import TeachingMaterial


def _validate_group_course(request, attrs, instance=None):
    tenant = request.tenant
    group = attrs.get("group", getattr(instance, "group", None))
    course = attrs.get("course", getattr(instance, "course", None))
    if group and group.tenant_id != tenant.id:
        raise serializers.ValidationError({"group": "Group belongs to another tenant."})
    if course and course.tenant_id != tenant.id:
        raise serializers.ValidationError({"course": "Course belongs to another tenant."})
    membership = getattr(request, "membership", None)
    if membership and membership.role == Membership.Role.TEACHER:
        # Without a group the material would reach every student of the centre.
        if group is None:
            raise serializers.ValidationError({"group": "Выберите свою группу."})
        if group.teacher_id != membership.id:
            raise serializers.ValidationError({"group": "You can only publish to your groups."})
    return group, course


class SignedMaterialFileMixin:
    """The file goes out as a short-lived signed link, not a public /media/ path."""

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if instance.file:
            data["file"] = signed_file_url(instance, request=self.context.get("request"))
        return data


class TeachingMaterialListSerializer(SignedMaterialFileMixin, serializers.ModelSerializer):
    word_count = serializers.SerializerMethodField()
    file_size = serializers.SerializerMethodField()

    class Meta:
        model = TeachingMaterial
        fields = [
            "id",
            "teacher",
            "group",
            "course",
            "title",
            "description",
            "material_type",
            "file",
            "link",
            "topic",
            "level",
            "author",
            "status",
            "is_published",
            "word_count",
            "file_size",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    def get_word_count(self, obj) -> int | None:
        return None

    def get_file_size(self, obj) -> int | None:
        if obj.file:
            try:
                return obj.file.size
            except Exception:
                return None
        return None


class TeachingMaterialSerializer(SignedMaterialFileMixin, serializers.ModelSerializer):
    class Meta:
        model = TeachingMaterial
        fields = [
            "id",
            "teacher",
            "group",
            "course",
            "title",
            "description",
            "material_type",
            "file",
            "link",
            "text_content",
            "topic",
            "level",
            "author",
            "status",
            "is_published",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["teacher", "created_at", "updated_at"]

    def validate(self, attrs):
        request = self.context["request"]
        _validate_group_course(request, attrs, self.instance)
        if "is_published" in attrs and "status" not in attrs:
            attrs["status"] = (
                TeachingMaterial.Status.PUBLISHED
                if attrs.pop("is_published")
                else TeachingMaterial.Status.DRAFT
            )
        material_type = attrs.get(
            "material_type",
            getattr(self.instance, "material_type", TeachingMaterial.MaterialType.FILE),
        )
        file = attrs.get("file", getattr(self.instance, "file", None))
        link = attrs.get("link", getattr(self.instance, "link", ""))
        text_content = attrs.get("text_content", getattr(self.instance, "text_content", ""))
        if (
            material_type
            in {TeachingMaterial.MaterialType.LINK, TeachingMaterial.MaterialType.VIDEO}
            and not link
        ):
            raise serializers.ValidationError({"link": "URL is required."})
        if material_type == TeachingMaterial.MaterialType.TEXT and not text_content.strip():
            raise serializers.ValidationError({"text_content": "Text content is required."})
        if (
            material_type
            in {
                TeachingMaterial.MaterialType.FILE,
                TeachingMaterial.MaterialType.PDF,
            }
            and not file
            and not getattr(self.instance, "file", None)
        ):
            raise serializers.ValidationError({"file": "File is required."})
        if file:
            validate_uploaded_material_file(file)
        return attrs
