from decimal import Decimal

from django.db import models
from django.db.models import F, Q

from core.models import TenantModel


class Course(TenantModel):
    name = models.CharField(max_length=150)
    description = models.TextField(blank=True)
    price = models.DecimalField(max_digits=14, decimal_places=2, default=Decimal("0"))
    currency = models.CharField(max_length=3, default="UZS")
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["tenant", "name"], name="academics_unique_course"),
            models.CheckConstraint(
                condition=Q(price__gte=0), name="academics_course_price_nonnegative"
            ),
        ]

    def __str__(self):
        return self.name


class Room(TenantModel):
    name = models.CharField(max_length=100)
    capacity = models.PositiveIntegerField(default=1)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["tenant", "name"], name="academics_unique_room"),
            models.CheckConstraint(
                condition=Q(capacity__gt=0), name="academics_room_capacity_positive"
            ),
        ]

    def __str__(self):
        return self.name


class Group(TenantModel):
    class Status(models.TextChoices):
        PLANNED = "planned", "Planned"
        ACTIVE = "active", "Active"
        COMPLETED = "completed", "Completed"
        ARCHIVED = "archived", "Archived"

    course = models.ForeignKey(Course, on_delete=models.PROTECT, related_name="groups")
    name = models.CharField(max_length=150)
    teacher = models.ForeignKey(
        "tenants.Membership",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="teaching_groups",
    )
    capacity = models.PositiveIntegerField(default=10)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PLANNED)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(fields=["tenant", "name"], name="academics_unique_group"),
            models.CheckConstraint(
                condition=Q(capacity__gt=0), name="academics_group_capacity_positive"
            ),
            models.CheckConstraint(
                condition=Q(end_date__isnull=True)
                | Q(start_date__isnull=True)
                | Q(end_date__gte=F("start_date")),
                name="academics_group_dates_valid",
            ),
        ]

    def __str__(self):
        return self.name


class Enrollment(TenantModel):
    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        PAUSED = "paused", "Paused"
        COMPLETED = "completed", "Completed"
        CANCELLED = "cancelled", "Cancelled"

    student = models.ForeignKey(
        "students.Student", on_delete=models.PROTECT, related_name="enrollments"
    )
    group = models.ForeignKey(Group, on_delete=models.PROTECT, related_name="enrollments")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE)
    joined_at = models.DateField()
    ended_at = models.DateField(null=True, blank=True)

    class Meta:
        ordering = ["-joined_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["student", "group"], name="academics_unique_enrollment"
            ),
        ]
