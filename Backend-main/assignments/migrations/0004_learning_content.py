import uuid

from django.db import migrations, models
import django.db.models.deletion


def migrate_published_status(apps, schema_editor):
    TeachingMaterial = apps.get_model("assignments", "TeachingMaterial")
    for row in TeachingMaterial.objects.all():
        if getattr(row, "is_published", True):
            row.status = "published"
        else:
            row.status = "draft"
        row.save(update_fields=["status"])


class Migration(migrations.Migration):

    dependencies = [
        ("assignments", "0003_assignment_attachment"),
    ]

    operations = [
        migrations.AddField(
            model_name="teachingmaterial",
            name="author",
            field=models.CharField(blank=True, default="", max_length=120),
        ),
        migrations.AddField(
            model_name="teachingmaterial",
            name="level",
            field=models.CharField(blank=True, default="", max_length=40),
        ),
        migrations.AddField(
            model_name="teachingmaterial",
            name="status",
            field=models.CharField(
                choices=[("draft", "Draft"), ("published", "Published"), ("archived", "Archived")],
                db_index=True,
                default="draft",
                max_length=20,
            ),
        ),
        migrations.AddField(
            model_name="teachingmaterial",
            name="text_content",
            field=models.TextField(blank=True, default=""),
        ),
        migrations.AddField(
            model_name="teachingmaterial",
            name="topic",
            field=models.CharField(blank=True, default="", max_length=120),
        ),
        migrations.AlterField(
            model_name="teachingmaterial",
            name="material_type",
            field=models.CharField(
                choices=[
                    ("file", "File"),
                    ("pdf", "PDF"),
                    ("link", "Link"),
                    ("video", "Video"),
                    ("text", "Text"),
                ],
                default="file",
                max_length=20,
            ),
        ),
        migrations.RunPython(migrate_published_status, migrations.RunPython.noop),
        migrations.AddIndex(
            model_name="teachingmaterial",
            index=models.Index(fields=["tenant", "teacher", "status"], name="assignments_tenant__tm_status"),
        ),
        migrations.CreateModel(
            name="VocabularySet",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("title", models.CharField(max_length=200)),
                ("description", models.TextField(blank=True, default="")),
                ("topic", models.CharField(blank=True, default="", max_length=120)),
                ("status", models.CharField(choices=[("draft", "Draft"), ("published", "Published"), ("archived", "Archived")], db_index=True, default="draft", max_length=20)),
                ("course", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="vocabulary_sets", to="academics.course")),
                ("group", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="vocabulary_sets", to="academics.group")),
                ("teacher", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="vocabulary_sets", to="tenants.membership")),
                ("tenant", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to="tenants.tenant")),
            ],
            options={
                "ordering": ["-created_at"],
            },
        ),
        migrations.CreateModel(
            name="Quiz",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("title", models.CharField(max_length=200)),
                ("description", models.TextField(blank=True, default="")),
                ("status", models.CharField(choices=[("draft", "Draft"), ("published", "Published"), ("archived", "Archived")], db_index=True, default="draft", max_length=20)),
                ("due_at", models.DateTimeField(blank=True, null=True)),
                ("max_score", models.PositiveIntegerField(default=0)),
                ("passing_score", models.PositiveIntegerField(blank=True, null=True)),
                ("attempt_limit", models.PositiveIntegerField(blank=True, null=True)),
                ("shuffle_questions", models.BooleanField(default=False)),
                ("shuffle_answers", models.BooleanField(default=False)),
                ("show_results", models.CharField(choices=[("score", "Score only"), ("score_mistakes", "Score and mistakes"), ("all", "All correct answers")], default="score_mistakes", max_length=20)),
                ("course", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="quizzes", to="academics.course")),
                ("group", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="quizzes", to="academics.group")),
                ("teacher", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="quizzes", to="tenants.membership")),
                ("tenant", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to="tenants.tenant")),
                ("vocabulary_set", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="generated_quizzes", to="assignments.vocabularyset")),
            ],
            options={
                "ordering": ["-created_at"],
            },
        ),
        migrations.CreateModel(
            name="QuizQuestion",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("question_type", models.CharField(choices=[("single", "Single choice"), ("multiple", "Multiple choice"), ("true_false", "True/False"), ("short_text", "Short text")], max_length=20)),
                ("text", models.TextField()),
                ("points", models.PositiveIntegerField(default=1)),
                ("position", models.PositiveIntegerField(default=0)),
                ("case_sensitive", models.BooleanField(default=False)),
                ("quiz", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="questions", to="assignments.quiz")),
                ("tenant", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to="tenants.tenant")),
            ],
            options={
                "ordering": ["position", "created_at"],
            },
        ),
        migrations.CreateModel(
            name="VocabularyEntry",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("word", models.CharField(max_length=200)),
                ("translation", models.CharField(max_length=200)),
                ("definition", models.TextField(blank=True, default="")),
                ("example", models.TextField(blank=True, default="")),
                ("pronunciation", models.CharField(blank=True, default="", max_length=120)),
                ("part_of_speech", models.CharField(blank=True, default="", max_length=40)),
                ("position", models.PositiveIntegerField(default=0)),
                ("tenant", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to="tenants.tenant")),
                ("vocabulary_set", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="entries", to="assignments.vocabularyset")),
            ],
            options={
                "ordering": ["position", "created_at"],
            },
        ),
        migrations.CreateModel(
            name="QuizAttempt",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("attempt_number", models.PositiveIntegerField(default=1)),
                ("started_at", models.DateTimeField(auto_now_add=True)),
                ("submitted_at", models.DateTimeField(blank=True, null=True)),
                ("score", models.PositiveIntegerField(blank=True, null=True)),
                ("max_score", models.PositiveIntegerField(blank=True, null=True)),
                ("correct_count", models.PositiveIntegerField(default=0)),
                ("status", models.CharField(choices=[("in_progress", "In progress"), ("submitted", "Submitted")], db_index=True, default="in_progress", max_length=20)),
                ("quiz", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="attempts", to="assignments.quiz")),
                ("student", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="quiz_attempts", to="students.student")),
                ("tenant", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to="tenants.tenant")),
            ],
            options={
                "ordering": ["-started_at"],
            },
        ),
        migrations.CreateModel(
            name="QuizAnswerOption",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("text", models.CharField(max_length=500)),
                ("is_correct", models.BooleanField(default=False)),
                ("position", models.PositiveIntegerField(default=0)),
                ("question", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="options", to="assignments.quizquestion")),
                ("tenant", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to="tenants.tenant")),
            ],
            options={
                "ordering": ["position", "created_at"],
            },
        ),
        migrations.CreateModel(
            name="QuizAcceptedAnswer",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("text", models.CharField(max_length=500)),
                ("question", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="accepted_answers", to="assignments.quizquestion")),
                ("tenant", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to="tenants.tenant")),
            ],
            options={
                "ordering": ["created_at"],
            },
        ),
        migrations.CreateModel(
            name="QuizResponse",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("text_answer", models.TextField(blank=True, default="")),
                ("is_correct", models.BooleanField(default=False)),
                ("points_awarded", models.PositiveIntegerField(default=0)),
                ("attempt", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="responses", to="assignments.quizattempt")),
                ("question", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="responses", to="assignments.quizquestion")),
                ("tenant", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to="tenants.tenant")),
                ("selected_options", models.ManyToManyField(blank=True, related_name="responses", to="assignments.quizansweroption")),
            ],
        ),
        migrations.AddIndex(
            model_name="vocabularyset",
            index=models.Index(fields=["tenant", "teacher", "status"], name="assignments_tenant__vs_status"),
        ),
        migrations.AddIndex(
            model_name="quiz",
            index=models.Index(fields=["tenant", "teacher", "status"], name="assignments_tenant__qz_status"),
        ),
        migrations.AddConstraint(
            model_name="quizattempt",
            constraint=models.UniqueConstraint(fields=("quiz", "student", "attempt_number"), name="assignments_unique_quiz_attempt"),
        ),
        migrations.AddConstraint(
            model_name="quizresponse",
            constraint=models.UniqueConstraint(fields=("attempt", "question"), name="assignments_unique_quiz_response"),
        ),
    ]
