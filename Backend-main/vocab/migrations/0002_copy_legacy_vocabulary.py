from django.db import migrations

from vocab.legacy import copy_legacy_vocabulary


def forwards(apps, schema_editor):
    copy_legacy_vocabulary(
        VocabularySet=apps.get_model("assignments", "VocabularySet"),
        VocabularyEntry=apps.get_model("assignments", "VocabularyEntry"),
        VocabList=apps.get_model("vocab", "VocabList"),
        VocabWord=apps.get_model("vocab", "VocabWord"),
    )


class Migration(migrations.Migration):
    dependencies = [
        ("vocab", "0001_initial"),
        (
            "assignments",
            "0005_rename_assignments_tenant__qz_status_assignments_tenant__f78700_idx_and_more",
        ),
    ]

    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
