from django.db import migrations

from homework.legacy import copy_legacy_assignments


def forwards(apps, schema_editor):
    copy_legacy_assignments(
        Assignment=apps.get_model("assignments", "Assignment"),
        AssignmentSubmission=apps.get_model("assignments", "AssignmentSubmission"),
        Homework=apps.get_model("homework", "Homework"),
        HomeworkAttachment=apps.get_model("homework", "HomeworkAttachment"),
        HomeworkSubmission=apps.get_model("homework", "HomeworkSubmission"),
        SubmissionFile=apps.get_model("homework", "SubmissionFile"),
    )


class Migration(migrations.Migration):
    dependencies = [
        ("homework", "0001_initial"),
        ("assignments", "0005_rename_assignments_tenant__qz_status_assignments_tenant__f78700_idx_and_more"),
    ]

    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
