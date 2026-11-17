from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from academics.models import Course, Enrollment, Group, Room
from academics.services import enroll_student
from attendance.models import Attendance
from attendance.services import save_attendance_batch
from core.management.demo_guard import ensure_demo_seed_allowed
from scheduling.models import Lesson
from scheduling.services import ScheduleConflict, save_lesson
from students.models import Student
from tenants.models import Membership, Tenant


class Command(BaseCommand):
    help = (
        "Fill a tenant with demo lessons and attendance marks for testing the attendance dashboard."
    )

    def add_arguments(self, parser):
        parser.add_argument("--slug", default="inha", help="Tenant slug (default: inha)")
        parser.add_argument(
            "--days", type=int, default=30, help="How many past days of lessons to ensure"
        )

    @transaction.atomic
    def handle(self, *args, **options):
        ensure_demo_seed_allowed()
        slug = options["slug"]
        days = max(7, options["days"])

        tenant = Tenant.objects.filter(slug=slug).first()
        if tenant is None:
            raise CommandError(
                f"Tenant '{slug}' not found. Run bootstrap_tenant or seed_demo first."
            )

        actor = self._actor(tenant)
        teacher = self._teacher(tenant)
        room = self._room(tenant)
        groups = self._ensure_groups(tenant, teacher)
        self._ensure_students(tenant, groups, actor)
        lessons = self._ensure_lessons(tenant, groups, teacher, room, actor, days)
        marked = self._seed_attendance(lessons, actor)

        self.stdout.write(self.style.SUCCESS(f"Attendance demo ready for {tenant.name} ({slug})"))
        self.stdout.write(
            f"Groups: {len(groups)} · Lessons touched: {len(lessons)} · Marks saved: {marked}"
        )

    def _actor(self, tenant):
        membership = (
            Membership.objects.filter(
                tenant=tenant,
                role__in=[Membership.Role.OWNER, Membership.Role.ADMIN],
                is_active=True,
            )
            .select_related("user")
            .first()
        )
        if membership:
            return membership.user
        membership = (
            Membership.objects.filter(tenant=tenant, is_active=True).select_related("user").first()
        )
        if membership:
            return membership.user
        raise CommandError(f"No staff user found for tenant {tenant.slug}")

    def _teacher(self, tenant):
        membership = (
            Membership.objects.filter(
                tenant=tenant,
                role=Membership.Role.TEACHER,
                is_active=True,
            )
            .select_related("user")
            .first()
        )
        if membership:
            return membership
        membership = (
            Membership.objects.filter(
                tenant=tenant,
                role__in=[Membership.Role.OWNER, Membership.Role.ADMIN],
                is_active=True,
            )
            .select_related("user")
            .first()
        )
        if membership:
            return membership
        raise CommandError(f"No teacher found for tenant {tenant.slug}")

    def _room(self, tenant):
        room, _ = Room.objects.get_or_create(
            tenant=tenant,
            name="A-101",
            defaults={"capacity": 16, "is_active": True},
        )
        return room

    def _ensure_groups(self, tenant, teacher):
        today = timezone.localdate()
        specs = [
            {
                "name": "English B1",
                "course": ("English", "General English"),
                "slots": [(time(9, 0), time(10, 0))],
                "weekdays": {0, 1, 2, 3, 4, 5, 6},
            },
            {
                "name": "Math A",
                "course": ("Математика", "5-9 классы"),
                "slots": [(time(16, 0), time(17, 30))],
                "weekdays": {0, 2, 4},
            },
            {
                "name": "IELTS Weekend",
                "course": ("IELTS", "Academic prep"),
                "slots": [(time(10, 0), time(12, 0))],
                "weekdays": {5, 6},
            },
        ]
        groups = []
        for spec in specs:
            course, _ = Course.objects.get_or_create(
                tenant=tenant,
                name=spec["course"][0],
                defaults={"description": spec["course"][1], "is_active": True},
            )
            group, _ = Group.objects.update_or_create(
                tenant=tenant,
                name=spec["name"],
                defaults={
                    "course": course,
                    "teacher": teacher,
                    "capacity": 12,
                    "start_date": today - timedelta(days=60),
                    "end_date": today + timedelta(days=120),
                    "status": Group.Status.ACTIVE,
                },
            )
            group._demo_slots = spec["slots"]
            group._demo_weekdays = spec["weekdays"]
            groups.append(group)
        return groups

    def _ensure_students(self, tenant, groups, actor):
        by_group = {
            "English B1": [
                ("Dilnoza Akhmedova", "998901100001"),
                ("Javohir Saidov", "998901100002"),
                ("Sabina Yusupova", "998901100003"),
                ("Madina Ergasheva", "998901100004"),
                ("Bobur Rakhimov", "998901100005"),
            ],
            "Math A": [
                ("Alisher Rakhimov", "998901100011"),
                ("Muhammad Kodirov", "998901100012"),
                ("Nilufar Karimova", "998901100013"),
            ],
            "IELTS Weekend": [
                ("Nigora Ismailova", "998901100021"),
                ("Shahzoda Aliyeva", "998901100022"),
                ("Oybek Nazarov", "998901100023"),
            ],
        }
        group_map = {group.name: group for group in groups}
        for group_name, rows in by_group.items():
            group = group_map.get(group_name)
            if not group:
                continue
            for full_name, phone in rows:
                phone_value = f"+{phone}"
                student, _ = Student.objects.get_or_create(
                    tenant=tenant,
                    phone=phone_value,
                    defaults={
                        "full_name": full_name,
                        "status": Student.Status.ACTIVE,
                    },
                )
                if student.full_name != full_name:
                    student.full_name = full_name
                    student.save(update_fields=["full_name"])
                try:
                    enroll_student(student=student, group=group, actor=actor)
                except ValidationError:
                    Enrollment.objects.update_or_create(
                        tenant=tenant,
                        student=student,
                        group=group,
                        defaults={
                            "status": Enrollment.Status.ACTIVE,
                            "joined_at": timezone.localdate() - timedelta(days=30),
                        },
                    )

    def _ensure_lessons(self, tenant, groups, teacher, room, actor, days):
        tz = ZoneInfo(tenant.timezone or "Asia/Tashkent")
        today = timezone.localdate()
        start_day = today - timedelta(days=days)
        lessons = []

        for group in groups:
            slots = getattr(group, "_demo_slots", [(time(9, 0), time(10, 0))])
            weekdays = getattr(group, "_demo_weekdays", set(range(7)))
            current = start_day
            while current <= today + timedelta(days=7):
                if current.weekday() not in weekdays:
                    current += timedelta(days=1)
                    continue
                for slot_start, slot_end in slots:
                    starts_at = timezone.make_aware(datetime.combine(current, slot_start), tz)
                    ends_at = timezone.make_aware(datetime.combine(current, slot_end), tz)
                    lesson = Lesson.objects.filter(
                        tenant=tenant,
                        group=group,
                        starts_at=starts_at,
                    ).first()
                    if lesson is None:
                        try:
                            lesson = save_lesson(
                                tenant=tenant,
                                actor=actor,
                                group=group,
                                teacher=teacher,
                                room=room,
                                starts_at=starts_at,
                                ends_at=ends_at,
                                topic=f"{group.name} · занятие",
                                status=Lesson.Status.SCHEDULED,
                            )
                        except ScheduleConflict:
                            lesson = Lesson.objects.filter(
                                tenant=tenant,
                                group=group,
                                starts_at__date=current,
                            ).first()
                    if lesson:
                        if lesson.starts_at <= timezone.now():
                            lesson.status = Lesson.Status.COMPLETED
                        lesson.save(update_fields=["status"])
                        lessons.append(lesson)
                current += timedelta(days=1)

        return sorted(
            {lesson.id: lesson for lesson in lessons if lesson}.values(),
            key=lambda item: item.starts_at,
        )

    def _seed_attendance(self, lessons, actor):
        now = timezone.now()
        today = timezone.localdate()
        saved_count = 0
        status_cycle = [
            Attendance.Status.PRESENT,
            Attendance.Status.PRESENT,
            Attendance.Status.LATE,
            Attendance.Status.ABSENT,
            Attendance.Status.EXCUSED,
        ]

        for lesson in lessons:
            if lesson.starts_at > now:
                continue

            enrolled = list(
                Enrollment.objects.filter(
                    tenant=lesson.tenant,
                    group=lesson.group,
                    status=Enrollment.Status.ACTIVE,
                ).select_related("student")
            )
            if not enrolled:
                continue

            lesson_day = timezone.localtime(lesson.starts_at).date()
            group_name = lesson.group.name

            if lesson_day == today and group_name == "IELTS Weekend":
                Attendance.objects.filter(tenant=lesson.tenant, lesson=lesson).delete()
                continue

            if lesson_day == today and group_name == "Math A":
                partial = enrolled[: max(1, len(enrolled) // 2)]
                entries = [
                    {
                        "student": item.student,
                        "status": Attendance.Status.PRESENT,
                        "comment": "",
                    }
                    for item in partial
                ]
                save_attendance_batch(lesson=lesson, entries=entries, actor=actor)
                saved_count += len(entries)
                continue

            entries = []
            for offset, item in enumerate(enrolled):
                status = status_cycle[(offset + lesson_day.toordinal()) % len(status_cycle)]
                if (
                    group_name == "Math A"
                    and status == Attendance.Status.PRESENT
                    and offset % 4 == 3
                ):
                    status = Attendance.Status.ABSENT
                comment = ""
                if status == Attendance.Status.ABSENT:
                    comment = "Болеет"
                elif status == Attendance.Status.LATE:
                    comment = "Опоздал на 10 минут"
                elif status == Attendance.Status.EXCUSED:
                    comment = "Уважительная причина"
                entries.append(
                    {
                        "student": item.student,
                        "status": status,
                        "comment": comment,
                    }
                )

            if group_name == "Math A" and lesson_day >= today - timedelta(days=3):
                for entry in entries:
                    if (
                        entry["status"] == Attendance.Status.PRESENT
                        and hash(entry["student"].id) % 5 == 0
                    ):
                        entry["status"] = Attendance.Status.ABSENT
                        entry["comment"] = "Не пришёл"

            save_attendance_batch(lesson=lesson, entries=entries, actor=actor)
            saved_count += len(entries)

        return saved_count
