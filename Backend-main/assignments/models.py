from django.db import models

from core.models import TenantModel


def teaching_material_path(instance, filename):
    return f"materials/{instance.tenant_id}/{filename}"


def assignment_attachment_path(instance, filename):
    return f"assignments/{instance.tenant_id}/{filename}"


class TeachingMaterial(TenantModel):
    class MaterialType(models.TextChoices):
        FILE = "file", "File"
        PDF = "pdf", "PDF"
        LINK = "link", "Link"
        VIDEO = "video", "Video"
        TEXT = "text", "Text"

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        PUBLISHED = "published", "Published"
        ARCHIVED = "archived", "Archived"

    teacher = models.ForeignKey(
        "tenants.Membership",
        on_delete=models.PROTECT,
        related_name="teaching_materials",
    )
    group = models.ForeignKey(
        "academics.Group",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="teaching_materials",
    )
    course = models.ForeignKey(
        "academics.Course",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="teaching_materials",
    )
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True, default="")
    material_type = models.CharField(
        max_length=20,
        choices=MaterialType.choices,
        default=MaterialType.FILE,
    )
    file = models.FileField(upload_to=teaching_material_path, blank=True, null=True)
    link = models.URLField(blank=True, default="")
    text_content = models.TextField(blank=True, default="")
    topic = models.CharField(max_length=120, blank=True, default="")
    level = models.CharField(max_length=40, blank=True, default="")
    author = models.CharField(max_length=120, blank=True, default="")
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.DRAFT,
        db_index=True,
    )
    is_published = models.BooleanField(default=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["tenant", "teacher", "status"])]

    def save(self, *args, **kwargs):
        self.is_published = self.status == self.Status.PUBLISHED
        super().save(*args, **kwargs)
