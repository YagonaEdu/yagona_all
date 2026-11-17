from django.db import migrations


class Migration(migrations.Migration):
    """Drop legacy homework, vocabulary and quiz tables (TeachingMaterial stays).

    Whole models are deleted child-first instead of field by field: removing fields that
    take part in unique constraints breaks SQLite table rebuilds and makes the migration
    irreversible.
    """

    dependencies = [
        (
            "assignments",
            "0005_rename_assignments_tenant__qz_status_assignments_tenant__f78700_idx_and_more",
        ),
        # Legacy rows are copied into homework/vocab before the tables are dropped.
        ("homework", "0002_copy_legacy_assignments"),
        ("vocab", "0002_copy_legacy_vocabulary"),
    ]

    operations = [
        migrations.DeleteModel(name="QuizResponse"),
        migrations.DeleteModel(name="QuizAcceptedAnswer"),
        migrations.DeleteModel(name="QuizAnswerOption"),
        migrations.DeleteModel(name="QuizAttempt"),
        migrations.DeleteModel(name="QuizQuestion"),
        migrations.DeleteModel(name="Quiz"),
        migrations.DeleteModel(name="VocabularyEntry"),
        migrations.DeleteModel(name="VocabularySet"),
        migrations.DeleteModel(name="AssignmentSubmission"),
        migrations.DeleteModel(name="Assignment"),
    ]
