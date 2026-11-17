from datetime import datetime, time
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.db.models import Count, DecimalField, ExpressionWrapper, F, Sum
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from academics.models import Enrollment, Group
from attendance.models import Attendance
from billing.models import Invoice, Payment
from core.permissions import HasActiveTenantLicense, TenantMemberPermission
from crm.models import Lead, LeadStage
from homework.models import HomeworkSubmission
from scheduling.models import Lesson
from students.models import Student
from tenants.models import Membership


class DashboardSummarySerializer(serializers.Serializer):
    leads = serializers.JSONField()
    active_students = serializers.IntegerField()
    lessons_today = serializers.IntegerField()
    overdue_invoices = serializers.IntegerField()
    overdue_total = serializers.CharField()
    collected_this_month = serializers.CharField()
    currency = serializers.CharField()


class DashboardSummaryView(APIView):
    permission_classes = [IsAuthenticated, TenantMemberPermission, HasActiveTenantLicense]
    # Centre-wide money and funnel figures: not for teachers (they have /teacher/dashboard).
    allowed_roles = [
        Membership.Role.OWNER,
        Membership.Role.ADMIN,
        Membership.Role.ACCOUNTANT,
    ]

    @extend_schema(responses=DashboardSummarySerializer)
    def get(self, request):
        tenant = request.tenant
        stages = LeadStage.objects.filter(tenant=tenant).annotate(lead_count=Count("leads"))
        total_leads = Lead.objects.filter(tenant=tenant).count()
        converted = Lead.objects.filter(tenant=tenant, converted_student__isnull=False).count()

        tenant_tz = ZoneInfo(tenant.timezone)
        local_today = timezone.now().astimezone(tenant_tz).date()
        day_start = timezone.make_aware(datetime.combine(local_today, time.min), tenant_tz)
        day_end = timezone.make_aware(datetime.combine(local_today, time.max), tenant_tz)

        balance_expression = ExpressionWrapper(
            F("amount") - F("paid_amount"),
            output_field=DecimalField(max_digits=14, decimal_places=2),
        )
        overdue = Invoice.objects.filter(
            tenant=tenant,
            due_at__lt=timezone.now(),
        ).exclude(status__in=[Invoice.Status.PAID, Invoice.Status.VOID])
        overdue_total = overdue.aggregate(total=Sum(balance_expression))["total"] or Decimal("0")
        collected = Payment.objects.filter(
            tenant=tenant,
            status=Payment.Status.SUCCEEDED,
            paid_at__gte=day_start.replace(day=1),
        ).aggregate(total=Sum("amount"))["total"] or Decimal("0")

        return Response(
            {
                "leads": {
                    "total": total_leads,
                    "converted": converted,
                    "conversion_rate": round((converted / total_leads * 100), 2)
                    if total_leads
                    else 0,
                    "by_stage": [
                        {"id": str(stage.id), "name": stage.name, "count": stage.lead_count}
                        for stage in stages
                    ],
                },
                "active_students": Student.objects.filter(
                    tenant=tenant, status=Student.Status.ACTIVE
                ).count(),
                "lessons_today": Lesson.objects.filter(
                    tenant=tenant, starts_at__range=(day_start, day_end)
                ).count(),
                "overdue_invoices": overdue.count(),
                "overdue_total": str(overdue_total),
                "collected_this_month": str(collected),
                "currency": tenant.currency,
            }
        )


class TeacherDashboardSerializer(serializers.Serializer):
    lessons_today = serializers.IntegerField()
    students_today = serializers.IntegerField()
    pending_reviews = serializers.IntegerField()
    unmarked_attendance = serializers.IntegerField()
    avg_attendance_pct = serializers.FloatField(allow_null=True)
    groups_count = serializers.IntegerField()
    students_count = serializers.IntegerField()


class TeacherDashboardView(APIView):
    permission_classes = [IsAuthenticated, TenantMemberPermission, HasActiveTenantLicense]
    allowed_roles = [Membership.Role.TEACHER]

    @extend_schema(responses=TeacherDashboardSerializer)
    def get(self, request):
        tenant = request.tenant
        membership = request.membership
        tenant_tz = ZoneInfo(tenant.timezone)
        local_today = timezone.now().astimezone(tenant_tz).date()
        day_start = timezone.make_aware(datetime.combine(local_today, time.min), tenant_tz)
        day_end = timezone.make_aware(datetime.combine(local_today, time.max), tenant_tz)

        groups = Group.objects.filter(tenant=tenant, teacher=membership, status=Group.Status.ACTIVE)
        group_ids = list(groups.values_list("id", flat=True))

        lessons_today = Lesson.objects.filter(
            tenant=tenant,
            teacher=membership,
            starts_at__range=(day_start, day_end),
            status=Lesson.Status.SCHEDULED,
        )
        lessons_today_count = lessons_today.count()

        students_today = (
            Enrollment.objects.filter(
                tenant=tenant,
                group_id__in=group_ids,
                status=Enrollment.Status.ACTIVE,
                group__lessons__starts_at__range=(day_start, day_end),
                group__lessons__teacher=membership,
            )
            .distinct()
            .count()
        )

        pending_reviews = HomeworkSubmission.objects.filter(
            tenant=tenant,
            homework__group__teacher=membership,
            status__in=[
                HomeworkSubmission.Status.SUBMITTED,
                HomeworkSubmission.Status.LATE,
            ],
        ).count()

        unmarked = 0
        for lesson in lessons_today.select_related("group"):
            expected = Enrollment.objects.filter(
                tenant=tenant,
                group=lesson.group,
                status=Enrollment.Status.ACTIVE,
            ).count()
            marked = Attendance.objects.filter(tenant=tenant, lesson=lesson).count()
            if expected > 0 and marked < expected:
                unmarked += 1

        attendance_rows = Attendance.objects.filter(
            tenant=tenant,
            lesson__teacher=membership,
            lesson__group_id__in=group_ids,
        )
        total_marks = attendance_rows.count()
        present_marks = attendance_rows.filter(
            status__in=[
                Attendance.Status.PRESENT,
                Attendance.Status.LATE,
                Attendance.Status.EXCUSED,
            ]
        ).count()
        avg_pct = round(present_marks / total_marks * 100, 1) if total_marks else None

        students_count = (
            Enrollment.objects.filter(
                tenant=tenant,
                group_id__in=group_ids,
                status=Enrollment.Status.ACTIVE,
            )
            .values("student")
            .distinct()
            .count()
        )

        return Response(
            {
                "lessons_today": lessons_today_count,
                "students_today": students_today,
                "pending_reviews": pending_reviews,
                "unmarked_attendance": unmarked,
                "avg_attendance_pct": avg_pct,
                "groups_count": groups.count(),
                "students_count": students_count,
            }
        )
