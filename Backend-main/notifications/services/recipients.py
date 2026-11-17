from django.shortcuts import get_object_or_404
from rest_framework.exceptions import ValidationError

from academics.models import Course, Enrollment, Group
from students.models import Student


def active_students_queryset(tenant):
    return Student.objects.filter(tenant=tenant, status=Student.Status.ACTIVE)


def active_students_with_app(tenant):
    return active_students_queryset(tenant).filter(user__isnull=False).select_related("user")


def resolve_recipient_students(
    tenant,
    recipient_type,
    *,
    student_ids=None,
    group_id=None,
    course_id=None,
):
    base = active_students_with_app(tenant)
    recipient_type = str(recipient_type or "").strip()

    if recipient_type == "student":
        if not student_ids or len(student_ids) != 1:
            raise ValidationError({"student_ids": "Exactly one student is required."})
        student = get_object_or_404(active_students_queryset(tenant), id=student_ids[0])
        if student.user_id is None:
            raise ValidationError({"student_ids": "Student has no app login."})
        return [student]

    if recipient_type == "students":
        if not student_ids:
            raise ValidationError({"student_ids": "At least one student is required."})
        unique_ids = list(dict.fromkeys(str(item) for item in student_ids))
        students = list(base.filter(id__in=unique_ids))
        if len(students) != len(unique_ids):
            raise ValidationError(
                {"student_ids": "One or more students are invalid for this tenant."}
            )
        return students

    if recipient_type == "group":
        if not group_id:
            raise ValidationError({"group_id": "Group is required."})
        group = Group.objects.filter(id=group_id, tenant=tenant).first()
        if group is None:
            raise ValidationError({"group_id": "Group not found in this tenant."})
        student_ids_qs = (
            Enrollment.objects.filter(
                tenant=tenant,
                group=group,
                status=Enrollment.Status.ACTIVE,
            )
            .values_list("student_id", flat=True)
            .distinct()
        )
        return list(base.filter(id__in=student_ids_qs))

    if recipient_type == "course":
        if not course_id:
            raise ValidationError({"course_id": "Course is required."})
        course = Course.objects.filter(id=course_id, tenant=tenant).first()
        if course is None:
            raise ValidationError({"course_id": "Course not found in this tenant."})
        group_ids = Group.objects.filter(tenant=tenant, course=course).values_list("id", flat=True)
        student_ids_qs = (
            Enrollment.objects.filter(
                tenant=tenant,
                group_id__in=group_ids,
                status=Enrollment.Status.ACTIVE,
            )
            .values_list("student_id", flat=True)
            .distinct()
        )
        return list(base.filter(id__in=student_ids_qs))

    if recipient_type == "all_students":
        return list(base)

    raise ValidationError({"recipient_type": "Unsupported recipient type."})
