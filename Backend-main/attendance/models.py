from django.conf import settings
from django.db import models

from core.models import TenantModel


class Attendance(TenantModel):
    class Status(models.TextChoices):
        PRESENT = "present", "Present"
        ABSENT = "absent", "Absent"
        LATE = "late", "Late"
        EXCUSED = "excused", "Excused"

    lesson = models.ForeignKey(
        "scheduling.Lesson", on_delete=models.PROTECT, related_name="attendance"
    )
    student = models.ForeignKey(
        "students.Student", on_delete=models.PROTECT, related_name="attendance"
    )
    status = models.CharField(max_length=20, choices=Status.choices)
    comment = models.CharField(max_length=500, blank=True)
    marked_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL)

    class Meta:
        ordering = ["student__full_name"]
        constraints = [
            models.UniqueConstraint(fields=["lesson", "student"], name="attendance_unique_mark")
        ]
