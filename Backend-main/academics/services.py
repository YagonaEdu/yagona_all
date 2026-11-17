from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from audit.models import record_audit

from .models import Enrollment, Group


@transaction.atomic
def enroll_student(*, student, group, actor, request=None, joined_at=None):
    group = Group.objects.select_for_update().get(pk=group.pk, tenant=student.tenant)
    if student.tenant_id != group.tenant_id:
        raise ValidationError("Student and group must belong to the same tenant.")
    existing = Enrollment.objects.filter(student=student, group=group).first()
    if existing and existing.status != Enrollment.Status.CANCELLED:
        raise ValidationError({"student": "Student is already enrolled in this group."})
    # Coming back to a group takes a seat like a new enrollment does.
    active_count = group.enrollments.filter(status=Enrollment.Status.ACTIVE).count()
    if active_count >= group.capacity:
        raise ValidationError({"group": "Group capacity has been reached."})
    if existing:
        existing.status = Enrollment.Status.ACTIVE
        existing.ended_at = None
        existing.save(update_fields=["status", "ended_at", "updated_at"])
        record_audit(
            tenant=group.tenant,
            actor=actor,
            action="student.reenrolled",
            instance=existing,
            changes={"student_id": str(student.id), "group_id": str(group.id)},
            request=request,
        )
        return existing
    enrollment = Enrollment.objects.create(
        tenant=group.tenant,
        student=student,
        group=group,
        joined_at=joined_at or timezone.localdate(),
    )
    record_audit(
        tenant=group.tenant,
        actor=actor,
        action="student.enrolled",
        instance=enrollment,
        changes={"student_id": str(student.id), "group_id": str(group.id)},
        request=request,
    )
    return enrollment
