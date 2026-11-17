import uuid

from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("academics", "0003_course_price"),
        ("notifications", "0003_initial"),
        ("students", "0003_student_user_login"),
        migrations.swappable_dependency("users.User"),
    ]

    operations = [
        migrations.CreateModel(
            name="CenterNotification",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4, editable=False, primary_key=True, serialize=False
                    ),
                ),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("title", models.CharField(max_length=200)),
                ("message", models.TextField()),
                (
                    "category",
                    models.CharField(
                        choices=[
                            ("announcement", "Announcement"),
                            ("payment", "Payment"),
                            ("attendance", "Attendance"),
                            ("crm", "CRM"),
                            ("schedule", "Schedule"),
                            ("students", "Students"),
                            ("staff", "Staff"),
                            ("system", "System"),
                        ],
                        db_index=True,
                        default="announcement",
                        max_length=20,
                    ),
                ),
                (
                    "priority",
                    models.CharField(
                        choices=[
                            ("normal", "Normal"),
                            ("important", "Important"),
                            ("critical", "Critical"),
                        ],
                        db_index=True,
                        default="normal",
                        max_length=20,
                    ),
                ),
                (
                    "recipient_type",
                    models.CharField(
                        choices=[
                            ("student", "Student"),
                            ("students", "Students"),
                            ("group", "Group"),
                            ("course", "Course"),
                            ("all_students", "All students"),
                        ],
                        db_index=True,
                        max_length=20,
                    ),
                ),
                ("send_push", models.BooleanField(default=False)),
                ("recipients_count", models.PositiveIntegerField(default=0)),
                ("metadata", models.JSONField(blank=True, default=dict)),
                (
                    "course",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="center_notifications",
                        to="academics.course",
                    ),
                ),
                (
                    "created_by",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="sent_center_notifications",
                        to="users.user",
                    ),
                ),
                (
                    "group",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="center_notifications",
                        to="academics.group",
                    ),
                ),
                (
                    "tenant",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE, to="tenants.tenant"
                    ),
                ),
            ],
            options={"ordering": ["-created_at"]},
        ),
        migrations.CreateModel(
            name="CenterNotificationRecipient",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4, editable=False, primary_key=True, serialize=False
                    ),
                ),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("read_at", models.DateTimeField(blank=True, null=True)),
                ("delivered_at", models.DateTimeField(blank=True, null=True)),
                ("push_sent_at", models.DateTimeField(blank=True, null=True)),
                ("push_failed_at", models.DateTimeField(blank=True, null=True)),
                ("push_error", models.CharField(blank=True, default="", max_length=255)),
                (
                    "notification",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="recipients",
                        to="notifications.centernotification",
                    ),
                ),
                (
                    "student",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="notification_recipients",
                        to="students.student",
                    ),
                ),
                (
                    "tenant",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE, to="tenants.tenant"
                    ),
                ),
                (
                    "user",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="center_notification_recipients",
                        to="users.user",
                    ),
                ),
            ],
            options={"ordering": ["-created_at"]},
        ),
        migrations.CreateModel(
            name="DeviceToken",
            fields=[
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4, editable=False, primary_key=True, serialize=False
                    ),
                ),
                ("token", models.CharField(max_length=512, unique=True)),
                (
                    "platform",
                    models.CharField(
                        choices=[("android", "Android"), ("ios", "iOS")], max_length=20
                    ),
                ),
                ("is_active", models.BooleanField(default=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "user",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="device_tokens",
                        to="users.user",
                    ),
                ),
            ],
            options={"ordering": ["-updated_at"]},
        ),
        migrations.AddIndex(
            model_name="centernotification",
            index=models.Index(fields=["tenant", "created_at"], name="notificatio_tenant__a1b2c3_idx"),
        ),
        migrations.AddIndex(
            model_name="centernotificationrecipient",
            index=models.Index(
                fields=["tenant", "user", "read_at"], name="notificatio_tenant__d4e5f6_idx"
            ),
        ),
        migrations.AddIndex(
            model_name="centernotificationrecipient",
            index=models.Index(
                fields=["notification", "read_at"], name="notificatio_notific_g7h8i9_idx"
            ),
        ),
        migrations.AddConstraint(
            model_name="centernotificationrecipient",
            constraint=models.UniqueConstraint(
                fields=("notification", "student"), name="notifications_unique_center_recipient"
            ),
        ),
        migrations.AddIndex(
            model_name="devicetoken",
            index=models.Index(fields=["user", "is_active"], name="notificatio_user_id_j0k1l2_idx"),
        ),
    ]
