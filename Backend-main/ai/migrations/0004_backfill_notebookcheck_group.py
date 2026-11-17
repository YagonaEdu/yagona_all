from django.db import migrations


def backfill(apps, schema_editor):
    """Old checks: the homework's group, or the student's only active group."""
    NotebookCheck = apps.get_model("ai", "NotebookCheck")
    Enrollment = apps.get_model("academics", "Enrollment")
    for check in NotebookCheck.objects.filter(group__isnull=True).select_related(
        "homework_submission__homework"
    ):
        group_id = None
        if check.homework_submission_id:
            group_id = check.homework_submission.homework.group_id
        elif check.student_id:
            groups = list(
                Enrollment.objects.filter(student_id=check.student_id, status="active")
                .values_list("group_id", flat=True)
                .distinct()[:2]
            )
            group_id = groups[0] if len(groups) == 1 else None
        if group_id:
            NotebookCheck.objects.filter(pk=check.pk).update(group_id=group_id)


class Migration(migrations.Migration):
    dependencies = [("ai", "0003_notebookcheck_group"), ("academics", "0001_initial")]

    operations = [migrations.RunPython(backfill, migrations.RunPython.noop)]
