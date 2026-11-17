from django.db import transaction
from rest_framework.exceptions import PermissionDenied, ValidationError

from notifications.models import CenterNotification
from notifications.services.send import send_center_notification
from tenants.models import Membership

from .models import TeachingMaterial
from .validators import validate_material_file


def ensure_teacher_group(membership, group):
    if membership.role == Membership.Role.TEACHER and group.teacher_id != membership.id:
        raise PermissionDenied("You can only manage your own groups.")


def ensure_teacher_owns(*, membership, teacher_id):
    if membership.role == Membership.Role.TEACHER and teacher_id != membership.id:
        raise PermissionDenied("You can only manage your own content.")


@transaction.atomic
def publish_material(*, material, actor):
    material.status = TeachingMaterial.Status.PUBLISHED
    material.save(update_fields=["status", "is_published", "updated_at"])
    if material.group_id:
        send_center_notification(
            tenant=material.tenant,
            created_by=actor,
            title="Новый материал",
            message=material.title,
            category=CenterNotification.Category.STUDENTS,
            priority=CenterNotification.Priority.NORMAL,
            recipient_type=CenterNotification.RecipientType.GROUP,
            send_push=True,
            group_id=material.group_id,
            metadata={"route": "materials", "material_id": str(material.id)},
        )
    return material


def validate_uploaded_material_file(uploaded_file):
    try:
        validate_material_file(uploaded_file)
    except ValueError as exc:
        raise ValidationError({"file": str(exc)}) from exc
