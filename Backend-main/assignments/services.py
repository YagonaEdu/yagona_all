from django.db.models import Q

from academics.models import Enrollment, Group
from students.services import linked_student
from tenants.models import Membership


def is_student(request):
    membership = getattr(request, "membership", None)
    return bool(membership and membership.role == Membership.Role.STUDENT)


def student_group_ids(request):
    student = linked_student(request)
    if student is None:
        return []
    return list(
        Enrollment.objects.filter(
            tenant=request.tenant, student=student, status=Enrollment.Status.ACTIVE
        ).values_list("group_id", flat=True)
    )


def student_content_q(request):
    """Content a student may read: their groups, or course-/centre-wide items."""
    group_ids = student_group_ids(request)
    course_ids = Group.objects.filter(id__in=group_ids).values_list("course_id", flat=True)
    return (
        Q(group_id__in=group_ids)
        | Q(group__isnull=True, course_id__in=course_ids)
        | Q(group__isnull=True, course__isnull=True)
    )


def ensure_teacher_group(membership, group):
    if membership.role == Membership.Role.TEACHER and group.teacher_id != membership.id:
        from rest_framework.exceptions import PermissionDenied

        raise PermissionDenied("You can only manage your own groups.")
