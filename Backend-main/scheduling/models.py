from django.db import models
from django.db.models import F, Q

from core.models import TenantModel


class ScheduleRule(TenantModel):
    group = models.ForeignKey(
        "academics.Group", on_delete=models.CASCADE, related_name="schedule_rules"
    )
    teacher = models.ForeignKey(
        "tenants.Membership", on_delete=models.PROTECT, related_name="schedule_rules"
    )
    room = models.ForeignKey(
        "academics.Room", on_delete=models.PROTECT, related_name="schedule_rules"
    )
    weekday = models.PositiveSmallIntegerField()
    starts_at = models.TimeField()
    ends_at = models.TimeField()
    valid_from = models.DateField()
    valid_until = models.DateField()
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["weekday", "starts_at"]
        constraints = [
            models.CheckConstraint(
                condition=Q(weekday__gte=0, weekday__lte=6), name="schedule_weekday_valid"
            ),
            models.CheckConstraint(
                condition=Q(ends_at__gt=F("starts_at")), name="schedule_rule_time_valid"
            ),
            models.CheckConstraint(
                condition=Q(valid_until__gte=F("valid_from")), name="schedule_rule_dates_valid"
            ),
        ]


class Lesson(TenantModel):
    class Status(models.TextChoices):
        SCHEDULED = "scheduled", "Scheduled"
        COMPLETED = "completed", "Completed"
        CANCELLED = "cancelled", "Cancelled"

    group = models.ForeignKey("academics.Group", on_delete=models.PROTECT, related_name="lessons")
    teacher = models.ForeignKey(
        "tenants.Membership", on_delete=models.PROTECT, related_name="lessons"
    )
    room = models.ForeignKey("academics.Room", on_delete=models.PROTECT, related_name="lessons")
    schedule_rule = models.ForeignKey(
        ScheduleRule, null=True, blank=True, on_delete=models.SET_NULL, related_name="lessons"
    )
    starts_at = models.DateTimeField()
    ends_at = models.DateTimeField()
    topic = models.CharField(max_length=255, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.SCHEDULED)

    class Meta:
        ordering = ["starts_at"]
        constraints = [
            models.CheckConstraint(
                condition=Q(ends_at__gt=F("starts_at")), name="lesson_time_valid"
            ),
            models.UniqueConstraint(
                fields=["schedule_rule", "starts_at"],
                condition=Q(schedule_rule__isnull=False),
                name="schedule_unique_generated_lesson",
            ),
        ]
        indexes = [
            models.Index(fields=["tenant", "starts_at", "status"]),
            models.Index(fields=["tenant", "group", "starts_at"]),
            models.Index(fields=["tenant", "teacher", "starts_at"]),
        ]
