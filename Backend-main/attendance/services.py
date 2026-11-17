from django.db import transaction
from rest_framework.exceptions import ValidationError

from academics.models import Enrollment
from audit.models import record_audit

from .models import Attendance


@transaction.atomic
def save_attendance_batch(*, lesson, entries, actor, request=None):
    student_ids = [entry["student"].id for entry in entries]
    enrolled = set(
        Enrollment.objects.filter(
            tenant=lesson.tenant,
            group=lesson.group,
            student_id__in=student_ids,
            status=Enrollment.Status.ACTIVE,
        ).values_list("student_id", flat=True)
    )
    missing = [str(student_id) for student_id in student_ids if student_id not in enrolled]
    if missing:
        raise ValidationError({"students": {"not_enrolled": missing}})

    saved = []
    for entry in entries:
        attendance, _ = Attendance.objects.update_or_create(
            tenant=lesson.tenant,
            lesson=lesson,
            student=entry["student"],
            defaults={
                "status": entry["status"],
                "comment": entry.get("comment", ""),
                "marked_by": actor,
            },
        )
        from billing.services import sync_attendance_credit

        sync_attendance_credit(attendance=attendance, actor=actor)
        saved.append(attendance)
    record_audit(
        tenant=lesson.tenant,
        actor=actor,
        action="attendance.bulk_updated",
        instance=lesson,
        changes={"student_ids": [str(item.student_id) for item in saved]},
        request=request,
    )
    return saved
