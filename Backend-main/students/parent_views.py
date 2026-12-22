"""Parent cabinet API: read-only views of a parent's own children in the current centre.

A parent is a Guardian whose `user` is the signed-in account (role "parent"). Every view
here is marked `parent_allowed`; core.permissions denies parents every other tenant view, so a
family sees only its children and nothing that belongs to the centre or to other families.
"""

from datetime import timedelta
from decimal import Decimal

from django.db.models import Count, Q
from django.http import Http404
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework.response import Response
from rest_framework.views import APIView

from academics.models import Enrollment
from attendance.models import Attendance
from billing.models import Invoice, Payment, StudentSubscription
from billing.services import subscription_balance
from core.viewsets import TenantModelViewSet
from homework.models import Homework, HomeworkSubmission
from notifications.models import CenterNotificationRecipient
from scheduling.models import Lesson
from tenants.models import Membership

from .models import Guardian, Student, StudentGuardian

UNPAID = (Invoice.Status.ISSUED, Invoice.Status.PARTIALLY_PAID, Invoice.Status.OVERDUE)
STATS_DAYS = 30
GRADES_DAYS = 90
LANGUAGES = ("uz", "ru", "en")


class ParentView(APIView):
    permission_classes = TenantModelViewSet.permission_classes
    allowed_roles = [Membership.Role.PARENT]
    parent_allowed = True

    def guardians(self):
        return Guardian.objects.filter(tenant=self.request.tenant, user=self.request.user)

    def children(self):
        return (
            Student.objects.filter(
                tenant=self.request.tenant,
                guardian_links__guardian__in=self.guardians(),
            )
            .exclude(status=Student.Status.ARCHIVED)
            .distinct()
            .order_by("full_name")
        )

    def child(self, pk):
        student = self.children().filter(pk=pk).first()
        if student is None:
            raise Http404
        return student


# --- facts about one child ----------------------------------------------------------------


def _person(membership):
    if membership is None:
        return ""
    user = membership.user
    return user.get_full_name() or user.phone or user.email or ""


def child_groups(student):
    rows = (
        Enrollment.objects.filter(student=student, status=Enrollment.Status.ACTIVE)
        .select_related("group__course", "group__teacher__user")
        .order_by("group__name")
    )
    return [
        {
            "id": row.group_id,
            "name": row.group.name,
            "course": row.group.course.name,
            "teacher": _person(row.group.teacher),
            "joined_at": row.joined_at,
        }
        for row in rows
    ]


def _group_ids(student):
    return list(
        Enrollment.objects.filter(student=student, status=Enrollment.Status.ACTIVE).values_list(
            "group_id", flat=True
        )
    )


def attendance_stats(student, *, days=STATS_DAYS, now=None):
    now = now or timezone.now()
    marks = Attendance.objects.filter(
        tenant_id=student.tenant_id,
        student=student,
        lesson__starts_at__gte=now - timedelta(days=days),
        lesson__starts_at__lte=now,
    ).aggregate(
        total=Count("id"),
        present=Count("id", filter=Q(status=Attendance.Status.PRESENT)),
        late=Count("id", filter=Q(status=Attendance.Status.LATE)),
        absent=Count("id", filter=Q(status=Attendance.Status.ABSENT)),
        excused=Count("id", filter=Q(status=Attendance.Status.EXCUSED)),
    )
    came = marks["present"] + marks["late"]
    counted = came + marks["absent"]  # an excused absence does not lower the rate
    marks["rate"] = round(came * 100 / counted) if counted else None
    marks["days"] = days
    return marks


def _graded(student, *, days=GRADES_DAYS, now=None):
    now = now or timezone.now()
    return (
        HomeworkSubmission.objects.filter(
            tenant_id=student.tenant_id,
            student=student,
            status=HomeworkSubmission.Status.GRADED,
            graded_at__gte=now - timedelta(days=days),
        )
        .select_related("homework__group__course", "graded_by")
        .order_by("-graded_at")
    )


def grade_row(sub):
    max_score = sub.homework.max_score
    percent = None
    if max_score and sub.score is not None:
        percent = round(sub.score * 100 / max_score)
    return {
        "id": sub.id,
        "homework_id": sub.homework_id,
        "title": sub.homework.title,
        "group": sub.homework.group.name,
        "course": sub.homework.group.course.name,
        "score": sub.score,
        "max_score": max_score,
        "percent": percent,
        "feedback": sub.feedback,
        "graded_by": sub.graded_by.get_full_name() if sub.graded_by else "",
        "graded_at": sub.graded_at,
    }


def average_percent(rows):
    values = [row["percent"] for row in rows if row["percent"] is not None]
    return round(sum(values) / len(values)) if values else None


def homework_rows(student, *, now=None):
    """Published homework of the child's groups with the child's own submission state."""
    now = now or timezone.now()
    homeworks = (
        Homework.objects.filter(
            tenant_id=student.tenant_id,
            group_id__in=_group_ids(student),
            is_published=True,
        )
        .select_related("group__course")
        .order_by("-due_at", "-published_at")
    )
    subs = {
        sub.homework_id: sub
        for sub in HomeworkSubmission.objects.filter(
            tenant_id=student.tenant_id, student=student, homework__in=homeworks
        )
    }
    handed_in = (
        HomeworkSubmission.Status.SUBMITTED,
        HomeworkSubmission.Status.LATE,
    )
    rows = []
    for hw in homeworks:
        sub = subs.get(hw.id)
        if sub is not None and sub.status == HomeworkSubmission.Status.GRADED:
            state = "graded"
        elif sub is not None and sub.status in handed_in:
            state = "submitted"
        elif sub is not None and sub.status == HomeworkSubmission.Status.RETURNED:
            state = "returned"
        elif hw.due_at and hw.due_at < now:
            state = "overdue"
        else:
            state = "todo"
        rows.append(
            {
                "id": hw.id,
                "title": hw.title,
                "description": hw.description,
                "group": hw.group.name,
                "course": hw.group.course.name,
                "due_at": hw.due_at,
                "max_score": hw.max_score,
                "state": state,
                "submitted_at": sub.submitted_at if sub else None,
                "score": sub.score if sub else None,
                "feedback": sub.feedback if sub else "",
                "graded_at": sub.graded_at if sub else None,
            }
        )
    return rows


def homework_counts(rows):
    return {
        "homework_todo": sum(1 for row in rows if row["state"] in ("todo", "returned")),
        "homework_overdue": sum(1 for row in rows if row["state"] == "overdue"),
    }


def debt(student):
    invoices = list(
        Invoice.objects.filter(tenant_id=student.tenant_id, student=student, status__in=UNPAID)
    )
    total = sum((inv.balance for inv in invoices), Decimal("0"))
    nearest = min((inv.due_at for inv in invoices if inv.balance > 0), default=None)
    currency = invoices[0].currency if invoices else (student.tenant.currency or "UZS")
    return {
        "amount": str(total),
        "currency": currency,
        "due_at": nearest,
        "overdue": any(inv.status == Invoice.Status.OVERDUE for inv in invoices),
    }


def lesson_rows(student, start, end):
    lessons = (
        Lesson.objects.filter(
            tenant_id=student.tenant_id,
            group_id__in=_group_ids(student),
            starts_at__gte=start,
            starts_at__lt=end,
        )
        .select_related("group__course", "room", "teacher__user")
        .order_by("starts_at")
    )
    marks = dict(
        Attendance.objects.filter(student=student, lesson__in=lessons).values_list(
            "lesson_id", "status"
        )
    )
    return [
        {
            "id": lesson.id,
            "starts_at": lesson.starts_at,
            "ends_at": lesson.ends_at,
            "topic": lesson.topic,
            "status": lesson.status,
            "group": lesson.group.name,
            "course": lesson.group.course.name,
            "room": lesson.room.name if lesson.room_id else "",
            "teacher": _person(lesson.teacher),
            "attendance": marks.get(lesson.id),
        }
        for lesson in lessons
    ]


def attendance_row(mark):
    return {
        "lesson_id": mark.lesson_id,
        "starts_at": mark.lesson.starts_at,
        "group": mark.lesson.group.name,
        "course": mark.lesson.group.course.name,
        "topic": mark.lesson.topic,
        "status": mark.status,
        "comment": mark.comment,
    }


def child_card(student, relationship=""):
    return {
        "id": student.id,
        "full_name": student.full_name,
        "birth_date": student.birth_date,
        "relationship": relationship,
        "groups": child_groups(student),
    }


def weak_topic_names(student):
    from ai.notebook import weak_topics

    return [item["topic"] for item in weak_topics(student, limit=5) if item.get("topic")]


# --- views ---------------------------------------------------------------------------------


class ParentChildrenView(ParentView):
    """GET /parent/children — the parent's children with headline numbers."""

    def get(self, request):
        relationships = _relationships(self)
        result = []
        for student in self.children():
            card = child_card(student, relationships.get(student.id, ""))
            card["stats"] = {
                "attendance": attendance_stats(student),
                "average_percent": average_percent([grade_row(s) for s in _graded(student)]),
                **homework_counts(homework_rows(student)),
                "debt": debt(student),
            }
            result.append(card)
        return Response(result)


def _relationships(view):
    return dict(
        StudentGuardian.objects.filter(guardian__in=view.guardians()).values_list(
            "student_id", "relationship"
        )
    )


class ParentOverviewView(ParentView):
    """GET /parent/children/{id}/overview — everything the home screen shows for one child."""

    def get(self, request, pk):
        from ai.parent_report import facts, template_report

        student = self.child(pk)
        now = timezone.now()
        language = request.query_params.get("lang", "uz")
        if language not in LANGUAGES:
            language = "uz"
        grades = [grade_row(sub) for sub in _graded(student, now=now)]
        homework = homework_rows(student, now=now)
        recent = (
            Attendance.objects.filter(student=student, lesson__starts_at__lte=now)
            .select_related("lesson__group__course")
            .order_by("-lesson__starts_at")[:8]
        )
        data = child_card(student, _relationships(self).get(student.id, ""))
        data.update(
            {
                "stats": {
                    "attendance": attendance_stats(student, now=now),
                    "average_percent": average_percent(grades),
                    "graded_count": len(grades),
                    **homework_counts(homework),
                    "debt": debt(student),
                },
                "next_lessons": lesson_rows(student, now, now + timedelta(days=14))[:5],
                "recent_grades": grades[:5],
                "recent_attendance": [attendance_row(mark) for mark in recent],
                "homework_due": [
                    row for row in homework if row["state"] in ("todo", "overdue", "returned")
                ][:5],
                "weak_topics": weak_topic_names(student),
                # The template, not the model: free, instant and the same facts the AI report uses.
                "weekly_report": template_report(
                    facts(student, now=now), language, student.tenant.name
                ),
            }
        )
        return Response(data)


class ParentScheduleView(ParentView):
    """GET /parent/children/{id}/schedule?from=&to= — lessons of the child's groups."""

    def get(self, request, pk):
        student = self.child(pk)
        start = parse_datetime(request.query_params.get("from") or "") or timezone.now()
        end = parse_datetime(request.query_params.get("to") or "") or start + timedelta(days=7)
        if end <= start or end - start > timedelta(days=62):
            end = start + timedelta(days=7)
        return Response(lesson_rows(student, start, end))


class ParentProgressView(ParentView):
    """GET /parent/children/{id}/progress — attendance history and grades."""

    def get(self, request, pk):
        student = self.child(pk)
        now = timezone.now()
        marks = (
            Attendance.objects.filter(
                student=student,
                lesson__starts_at__gte=now - timedelta(days=GRADES_DAYS),
                lesson__starts_at__lte=now,
            )
            .select_related("lesson__group__course")
            .order_by("-lesson__starts_at")
        )
        grades = [grade_row(sub) for sub in _graded(student, now=now)]
        return Response(
            {
                "attendance_stats": attendance_stats(student, days=GRADES_DAYS, now=now),
                "attendance": [attendance_row(mark) for mark in marks],
                "average_percent": average_percent(grades),
                "grades": grades,
                "weak_topics": weak_topic_names(student),
            }
        )


class ParentHomeworkView(ParentView):
    """GET /parent/children/{id}/homework — the child's homework and its state."""

    def get(self, request, pk):
        return Response(homework_rows(self.child(pk)))


class ParentPaymentsView(ParentView):
    """GET /parent/children/{id}/payments — invoices, payments and subscriptions."""

    def get(self, request, pk):
        student = self.child(pk)
        invoices = (
            Invoice.objects.filter(tenant=request.tenant, student=student)
            .exclude(status__in=[Invoice.Status.DRAFT, Invoice.Status.VOID])
            .order_by("-due_at")
        )
        payments = (
            Payment.objects.filter(tenant=request.tenant, invoice__student=student)
            .select_related("invoice")
            .order_by("-paid_at")
        )
        subscriptions = (
            StudentSubscription.objects.filter(tenant=request.tenant, student=student)
            .select_related("plan")
            .order_by("-starts_on")
        )
        return Response(
            {
                "debt": debt(student),
                "invoices": [
                    {
                        "id": inv.id,
                        "number": inv.number,
                        "description": inv.description,
                        "amount": str(inv.amount),
                        "paid_amount": str(inv.paid_amount),
                        "balance": str(inv.balance),
                        "currency": inv.currency,
                        "due_at": inv.due_at,
                        "status": inv.status,
                    }
                    for inv in invoices
                ],
                "payments": [
                    {
                        "id": pay.id,
                        "amount": str(pay.amount),
                        "currency": pay.invoice.currency,
                        "method": pay.method,
                        "status": pay.status,
                        "paid_at": pay.paid_at,
                        "invoice_number": pay.invoice.number,
                        "description": pay.invoice.description,
                    }
                    for pay in payments
                ],
                "subscriptions": [
                    {
                        "id": sub.id,
                        "plan": sub.plan.name if sub.plan_id else "",
                        "starts_on": sub.starts_on,
                        "ends_on": sub.ends_on,
                        "status": sub.status,
                        "total_lessons": sub.total_lessons,
                        "remaining_lessons": (
                            subscription_balance(sub) if sub.total_lessons is not None else None
                        ),
                    }
                    for sub in subscriptions
                ],
            }
        )


class ParentNotificationsView(ParentView):
    """GET /parent/notifications — centre messages sent to any of the parent's children."""

    def get(self, request):
        rows = (
            CenterNotificationRecipient.objects.filter(
                tenant=request.tenant, student__in=self.children()
            )
            .select_related("notification", "student")
            .order_by("-notification__created_at")[:100]
        )
        return Response(
            [
                {
                    "id": row.id,
                    "title": row.notification.title,
                    "message": row.notification.message,
                    "category": row.notification.category,
                    "priority": row.notification.priority,
                    "created_at": row.notification.created_at,
                    "student_id": row.student_id,
                    "student": row.student.full_name,
                }
                for row in rows
            ]
        )


class ParentProfileView(ParentView):
    """GET /parent/profile — the parent, the centre's contacts and the children."""

    def get(self, request):
        tenant = request.tenant
        guardian = self.guardians().first()
        relationships = _relationships(self)
        return Response(
            {
                "full_name": guardian.full_name if guardian else request.user.get_full_name(),
                "phone": request.user.phone or "",
                "email": request.user.email or "",
                "centre": {
                    "name": tenant.name,
                    "phone": tenant.contact_phone,
                    "phone_secondary": tenant.contact_phone_secondary,
                    "email": tenant.contact_email,
                    "telegram": tenant.telegram,
                    "address": tenant.legal_address,
                },
                "children": [
                    child_card(student, relationships.get(student.id, ""))
                    for student in self.children()
                ],
            }
        )
