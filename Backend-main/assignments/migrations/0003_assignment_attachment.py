# Generated manually for assignment attachments

from django.db import migrations, models
import assignments.models


class Migration(migrations.Migration):

    dependencies = [
        ("assignments", "0002_rename_assignments_tenant__8b0f8d_idx_assignments_tenant__df35f8_idx"),
    ]

    operations = [
        migrations.AddField(
            model_name="assignment",
            name="attachment",
            field=models.FileField(
                blank=True,
                null=True,
                upload_to=assignments.models.assignment_attachment_path,
            ),
        ),
    ]
