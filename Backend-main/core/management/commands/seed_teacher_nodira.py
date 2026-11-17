"""Seed rich demo data for teacher Nodira Karimova (Inha Academy)."""

from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from academics.models import Course, Enrollment, Group, Room
from academics.services import enroll_student
from assignments.models import TeachingMaterial
from attendance.models import Attendance
from attendance.services import save_attendance_batch
from core.management.demo_guard import ensure_demo_seed_allowed
from homework.models import Homework, HomeworkSubmission
from scheduling.models import Lesson, ScheduleRule
from scheduling.services import ScheduleConflict, save_lesson
from students.models import Student
from tenants.models import Membership, Tenant
from users.models import User
from vocab.models import VocabAttempt, VocabExam, VocabList, VocabWord

NODIRA_EMAIL = "teacher1@inha.example.com"
DEFAULT_SLUG = "inha"
DEFAULT_PASSWORD = "StrongPass123"

GROUP_SPECS = [
    {
        "name": "English B1",
        "course": ("Английский", "General English B1"),
        "room": "A-203",
        "capacity": 12,
        "slots": [(time(11, 0), time(12, 30))],
        "weekdays": {0, 1, 2, 3, 4},
        "students": [
            ("Алишер Рахимов", "+998901110001"),
            ("Дилноза Ахмедова", "+998901110002"),
            ("Жавохир Саидов", "+998901110003"),
            ("Сабина Юсупова", "+998901110004"),
            ("Мадина Эргашева", "+998901110005"),
            ("Камрон Ибрагимов", "+998901110006"),
            ("Лола Хасанова", "+998901110007"),
            ("Бехзод Тошматов", "+998901110008"),
            ("Умид Собиров", "+998901110009"),
            ("Фарход Усманов", "+998901110010"),
            ("Зухра Каримова", "+998901110011"),
            ("Ислом Турсунов", "+998901110012"),
        ],
    },
    {
        "name": "Math A",
        "course": ("Математика", "5-9 классы"),
        "room": "A-201",
        "capacity": 14,
        "slots": [(time(16, 0), time(17, 30))],
        "weekdays": {0, 2, 4},
        "students": [
            ("Мухаммад Кодиров", "+998901120001"),
            ("Нигора Исмаилова", "+998901120002"),
            ("Ойбек Назаров", "+998901120003"),
            ("Шахзода Алиева", "+998901120004"),
        ],
    },
]

ASSIGNMENT_SPECS = [
    {
        "group": "English B1",
        "title": "Unit 5 — Vocabulary",
        "description": "Выучить новые слова и выполнить упражнения 1–5.",
        "due_days": 2,
        "max_score": 100,
    },
    {
        "group": "English B1",
        "title": "Reading — Chapter 4",
        "description": "Прочитать главу 4 и ответить на вопросы 1–8.",
        "due_days": 5,
        "max_score": 100,
    },
    {
        "group": "Math A",
        "title": "Дроби — упражнения",
        "description": "Решить задачи 12–20 из учебника.",
        "due_days": 3,
        "max_score": 50,
    },
]

MATERIAL_SPECS = [
    {
        "group": "English B1",
        "title": "English Grammar B1",
        "description": "PDF учебник по грамматике",
        "link": "https://example.com/materials/english-grammar-b1.pdf",
        "material_type": TeachingMaterial.MaterialType.PDF,
        "topic": "Grammar",
        "level": "B1",
        "status": TeachingMaterial.Status.PUBLISHED,
    },
    {
        "group": "English B1",
        "title": "Unit 5 — Word list",
        "description": "Список слов к юниту 5",
        "link": "https://example.com/materials/english-b1-unit5.pdf",
        "material_type": TeachingMaterial.MaterialType.LINK,
        "topic": "Vocabulary",
        "level": "B1",
        "status": TeachingMaterial.Status.PUBLISHED,
    },
    {
        "group": "English B1",
        "title": "Present Perfect — видео",
        "description": "YouTube объяснение темы",
        "link": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        "material_type": TeachingMaterial.MaterialType.VIDEO,
        "topic": "Grammar",
        "level": "B1",
        "status": TeachingMaterial.Status.PUBLISHED,
    },
    {
        "group": "English B1",
        "title": "Reading — Chapter 4",
        "description": "Текст для чтения и обсуждения",
        "text_content": (
            "London is the capital of the United Kingdom. "
            "It is one of the most visited cities in the world."
        ),
        "material_type": TeachingMaterial.MaterialType.TEXT,
        "topic": "Reading",
        "level": "B1",
        "status": TeachingMaterial.Status.PUBLISHED,
    },
    {
        "group": "Math A",
        "title": "Шпаргалка по дробям",
        "description": "Краткая памятка",
        "link": "https://example.com/materials/math-fractions.pdf",
        "material_type": TeachingMaterial.MaterialType.LINK,
        "topic": "Fractions",
        "level": "A",
        "status": TeachingMaterial.Status.PUBLISHED,
    },
    {
        "group": "English B1",
        "title": "IELTS Writing tips (черновик)",
        "description": "Черновик материала",
        "link": "",
        "material_type": TeachingMaterial.MaterialType.TEXT,
        "text_content": "Draft notes for IELTS writing task 2.",
        "topic": "IELTS",
        "level": "B1",
        "status": TeachingMaterial.Status.DRAFT,
    },
]

VOCABULARY_SPECS = [
    {
        "group": "English B1",
        "title": "IELTS Vocabulary — Environment",
        "description": "25 слов по теме Environment",
        "topic": "Environment",
        "is_published": True,
        "entries": [
            (
                "achievement",
                "достижение",
                "something successfully completed",
                "Passing IELTS was a major achievement.",
            ),
            (
                "environment",
                "окружающая среда",
                "the natural world",
                "We must protect the environment.",
            ),
            (
                "pollution",
                "загрязнение",
                "harmful substances in air/water",
                "Air pollution is a serious problem.",
            ),
            (
                "renewable",
                "возобновляемый",
                "can be replaced naturally",
                "Solar energy is renewable.",
            ),
            (
                "climate",
                "климат",
                "weather conditions over time",
                "Climate change affects everyone.",
            ),
            (
                "recycle",
                "перерабатывать",
                "process used materials again",
                "We recycle paper and plastic.",
            ),
            (
                "wildlife",
                "дикая природа",
                "animals living naturally",
                "Wildlife needs protected habitats.",
            ),
            (
                "conservation",
                "сохранение",
                "protection of nature",
                "Conservation efforts save species.",
            ),
            (
                "sustainable",
                "устойчивый",
                "able to continue without damage",
                "Sustainable farming protects soil.",
            ),
            (
                "ecosystem",
                "экосистема",
                "community of living organisms",
                "Forests are complex ecosystems.",
            ),
        ],
    },
    {
        "group": "English B1",
        "title": "Unit 5 — Daily words",
        "description": "Базовые слова юнита 5",
        "topic": "Unit 5",
        "is_published": True,
        "entries": [
            ("apple", "яблоко", "", "I eat an apple every day."),
            ("book", "книга", "", "This book is interesting."),
            ("teacher", "учитель", "", "Our teacher is very kind."),
            ("student", "ученик", "", "Every student has a notebook."),
            ("school", "школа", "", "School starts at eight."),
        ],
    },
]


class Command(BaseCommand):
    help = "Create demo lessons, students, assignments and materials for Nodira Karimova."

    def add_arguments(self, parser):
        parser.add_argument("--slug", default=DEFAULT_SLUG, help="Tenant slug (default: inha)")
        parser.add_argument("--email", default=NODIRA_EMAIL, help="Teacher email")

    @transaction.atomic
    def handle(self, *args, **options):
        ensure_demo_seed_allowed()
        slug = options["slug"]
        email = options["email"].strip().lower()

        tenant = Tenant.objects.filter(slug=slug).first()
        if tenant is None:
            raise CommandError(f"Tenant '{slug}' not found. Run: python manage.py seed_full_demo")

        teacher = self._resolve_teacher(tenant, email)
        actor = self._actor(tenant)
        groups = self._ensure_groups(tenant, teacher)
        students_total = self._ensure_students(tenant, groups, actor)
        rules = self._ensure_schedule_rules(tenant, groups, teacher)
        lessons = self._ensure_lessons(tenant, groups, teacher, actor)
        lessons = self._ensure_today_lessons(tenant, groups, teacher, actor, lessons)
        marked = self._seed_attendance(lessons, actor)
        assignments, submissions = self._seed_assignments(tenant, teacher, groups, actor)
        materials = self._seed_materials(tenant, teacher, groups)
        vocabulary = self._seed_vocabulary(tenant, teacher, groups)
        exams, attempts = self._seed_exams(tenant, teacher, groups)

        self.stdout.write(
            self.style.SUCCESS(
                f"Demo data ready for {teacher.user.get_full_name()} @ {tenant.name}"
            )
        )
        self.stdout.write(f"  Groups: {len(groups)}")
        self.stdout.write(f"  Students: {students_total}")
        self.stdout.write(f"  Schedule rules: {rules}")
        today = timezone.localdate()
        today_count = sum(1 for lesson in lessons if lesson.starts_at.date() == today)
        self.stdout.write(f"  Lessons: {len(lessons)} (today: {today_count})")
        self.stdout.write(f"  Attendance marks: {marked}")
        self.stdout.write(f"  Assignments: {assignments} · Submissions: {submissions}")
        self.stdout.write(
            f"  Materials: {materials} · Vocabulary: {vocabulary} · "
            f"Exams: {exams} · Attempts: {attempts}"
        )
        self.stdout.write("")
        self.stdout.write(f"Login: {email} / {DEFAULT_PASSWORD}")
        self.stdout.write(f"Cabinet: /education/{slug}")

    def _resolve_teacher(self, tenant, email):
        membership = (
            Membership.objects.filter(
                tenant=tenant,
                role=Membership.Role.TEACHER,
                user__email__iexact=email,
                is_active=True,
            )
            .select_related("user")
            .first()
        )
        if membership:
            user = membership.user
            user.first_name = "Нодира"
            user.last_name = "Каримова"
            user.save(update_fields=["first_name", "last_name"])
            membership.position = "Преподаватель английского"
            membership.save(update_fields=["position"])
            return membership

        user, created = User.objects.get_or_create(
            email=email,
            defaults={
                "first_name": "Нодира",
                "last_name": "Каримова",
                "phone": "+998701100001",
            },
        )
        if created:
            user.set_password(DEFAULT_PASSWORD)
            user.save()
        membership, _ = Membership.objects.update_or_create(
            tenant=tenant,
            user=user,
            defaults={
                "role": Membership.Role.TEACHER,
                "is_active": True,
                "position": "Преподаватель английского",
            },
        )
        return membership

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
        raise CommandError(f"No owner/admin for tenant {tenant.slug}")

    def _ensure_groups(self, tenant, teacher):
        today = timezone.localdate()
        groups = []
        for spec in GROUP_SPECS:
            course, _ = Course.objects.update_or_create(
                tenant=tenant,
                name=spec["course"][0],
                defaults={"description": spec["course"][1], "is_active": True},
            )
            room, _ = Room.objects.update_or_create(
                tenant=tenant,
                name=spec["room"],
                defaults={"capacity": spec["capacity"], "is_active": True},
            )
            group, _ = Group.objects.update_or_create(
                tenant=tenant,
                name=spec["name"],
                defaults={
                    "course": course,
                    "teacher": teacher,
                    "capacity": spec["capacity"],
                    "start_date": today - timedelta(days=60),
                    "end_date": today + timedelta(days=180),
                    "status": Group.Status.ACTIVE,
                },
            )
            if group.teacher_id != teacher.id:
                group.teacher = teacher
                group.save(update_fields=["teacher"])
            group._demo = spec
            group._demo_room = room
            groups.append(group)
        return groups

    def _ensure_students(self, tenant, groups, actor):
        total = 0
        for group in groups:
            spec = group._demo
            for full_name, phone in spec["students"]:
                student, _ = Student.objects.update_or_create(
                    tenant=tenant,
                    phone=phone,
                    defaults={
                        "full_name": full_name,
                        "status": Student.Status.ACTIVE,
                        "email": f"{phone.replace('+', '')}@demo.example.com",
                    },
                )
                try:
                    enroll_student(student=student, group=group, actor=actor)
                except ValidationError:
                    Enrollment.objects.update_or_create(
                        tenant=tenant,
                        student=student,
                        group=group,
                        defaults={
                            "status": Enrollment.Status.ACTIVE,
                            "joined_at": timezone.localdate() - timedelta(days=45),
                        },
                    )
                total += 1
        return total

    def _ensure_schedule_rules(self, tenant, groups, teacher):
        today = timezone.localdate()
        count = 0
        for group in groups:
            spec = group._demo
            room = group._demo_room
            for weekday in spec["weekdays"]:
                for slot_start, slot_end in spec["slots"]:
                    _, created = ScheduleRule.objects.update_or_create(
                        tenant=tenant,
                        group=group,
                        weekday=weekday,
                        starts_at=slot_start,
                        defaults={
                            "teacher": teacher,
                            "room": room,
                            "ends_at": slot_end,
                            "valid_from": today - timedelta(days=90),
                            "valid_until": today + timedelta(days=180),
                            "is_active": True,
                        },
                    )
                    if created:
                        count += 1
        return count

    def _ensure_lessons(self, tenant, groups, teacher, actor):
        tz = ZoneInfo(tenant.timezone or "Asia/Tashkent")
        today = timezone.localdate()
        start_day = today - timedelta(days=21)
        end_day = today + timedelta(days=7)
        lessons = []
        now = timezone.now()

        for group in groups:
            spec = group._demo
            room = group._demo_room
            current = start_day
            while current <= end_day:
                if current.weekday() not in spec["weekdays"]:
                    current += timedelta(days=1)
                    continue
                for slot_start, slot_end in spec["slots"]:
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
                                topic=f"{group.name} · {spec['course'][0]}",
                                status=Lesson.Status.SCHEDULED,
                            )
                        except ScheduleConflict:
                            lesson = Lesson.objects.filter(
                                tenant=tenant,
                                group=group,
                                starts_at__date=current,
                            ).first()
                    if lesson:
                        if lesson.teacher_id != teacher.id:
                            lesson.teacher = teacher
                        if lesson.starts_at < now and lesson.status != Lesson.Status.CANCELLED:
                            lesson.status = Lesson.Status.COMPLETED
                        elif lesson.starts_at.date() == today:
                            lesson.status = Lesson.Status.SCHEDULED
                        lesson.topic = lesson.topic or f"{group.name} · занятие"
                        lesson.save(update_fields=["teacher", "status", "topic"])
                        lessons.append(lesson)
                current += timedelta(days=1)
        return lessons

    def _ensure_today_lessons(self, tenant, groups, teacher, actor, lessons):
        """Guarantee at least one lesson per group today (for dashboard demo on any weekday)."""
        tz = ZoneInfo(tenant.timezone or "Asia/Tashkent")
        today = timezone.localdate()
        now = timezone.now()
        known_ids = {lesson.id for lesson in lessons}

        for group in groups:
            spec = group._demo
            room = group._demo_room
            slot_start, slot_end = spec["slots"][0]
            starts_at = timezone.make_aware(datetime.combine(today, slot_start), tz)
            ends_at = timezone.make_aware(datetime.combine(today, slot_end), tz)

            lesson = Lesson.objects.filter(
                tenant=tenant,
                group=group,
                starts_at__date=today,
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
                        topic=f"{group.name} · {spec['course'][0]}",
                        status=Lesson.Status.SCHEDULED,
                    )
                except ScheduleConflict:
                    lesson = Lesson.objects.filter(
                        tenant=tenant,
                        group=group,
                        starts_at__date=today,
                    ).first()

            if lesson:
                lesson.teacher = teacher
                lesson.room = room
                if lesson.starts_at < now:
                    lesson.status = Lesson.Status.COMPLETED
                else:
                    lesson.status = Lesson.Status.SCHEDULED
                lesson.save(update_fields=["teacher", "room", "status"])
                if lesson.id not in known_ids:
                    lessons.append(lesson)
                    known_ids.add(lesson.id)

        return lessons

    def _seed_attendance(self, lessons, actor):
        now = timezone.now()
        today = timezone.localdate()
        marked = 0

        for lesson in lessons:
            if lesson.starts_at >= now:
                continue
            if lesson.starts_at.date() == today:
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

            existing = Attendance.objects.filter(lesson=lesson).count()
            if existing >= len(enrolled):
                continue

            statuses = [
                Attendance.Status.PRESENT,
                Attendance.Status.PRESENT,
                Attendance.Status.LATE,
                Attendance.Status.ABSENT,
                Attendance.Status.EXCUSED,
            ]
            entries = []
            for index, row in enumerate(enrolled):
                status = statuses[index % len(statuses)]
                entries.append({"student": row.student, "status": status, "comment": ""})

            save_attendance_batch(lesson=lesson, entries=entries, actor=actor)
            marked += len(entries)

        return marked

    def _seed_assignments(self, tenant, teacher, groups, actor):
        group_map = {g.name: g for g in groups}
        now = timezone.now()
        homework_count = 0
        submission_count = 0

        for spec in ASSIGNMENT_SPECS:
            group = group_map.get(spec["group"])
            if not group:
                continue
            homework, _ = Homework.objects.update_or_create(
                tenant=tenant,
                group=group,
                title=spec["title"],
                defaults={
                    "description": spec["description"],
                    "due_at": now + timedelta(days=spec["due_days"], hours=18),
                    "max_score": spec["max_score"],
                    "allow_late": True,
                    "allow_resubmit": True,
                    "is_published": True,
                    # Stamped directly so re-seeding never notifies students.
                    "published_at": now,
                    "reminded_at": now,
                    "created_by": teacher.user,
                },
            )
            homework_count += 1

            enrolled = Enrollment.objects.filter(
                tenant=tenant, group=group, status=Enrollment.Status.ACTIVE
            ).select_related("student")
            for index, row in enumerate(enrolled):
                if index % 4 == 3:
                    # Not handed in: no submission row at all.
                    HomeworkSubmission.objects.filter(
                        homework=homework, student=row.student
                    ).delete()
                    continue
                graded = index % 3 != 2
                score = None
                feedback = ""
                if graded:
                    base = 78 + (index % 15) if index % 2 else 85 + (index % 10)
                    score = round(base * spec["max_score"] / 100)
                    feedback = (
                        "Хорошая работа. Повтори ошибки из упражнения 3."
                        if index % 2
                        else "Отлично!"
                    )
                HomeworkSubmission.objects.update_or_create(
                    tenant=tenant,
                    homework=homework,
                    student=row.student,
                    defaults={
                        "status": (
                            HomeworkSubmission.Status.GRADED
                            if graded
                            else HomeworkSubmission.Status.SUBMITTED
                        ),
                        "text": "Demo answer",
                        "submitted_at": now - timedelta(days=1, hours=index),
                        "attempt": 1,
                        "score": score,
                        "feedback": feedback,
                        "graded_at": now - timedelta(hours=2) if graded else None,
                        "graded_by": actor if graded else None,
                    },
                )
                submission_count += 1

        draft_group = group_map.get("English B1")
        if draft_group:
            Homework.objects.update_or_create(
                tenant=tenant,
                group=draft_group,
                title="Unit 6 — Grammar (черновик)",
                defaults={
                    "description": "Черновик задания",
                    "is_published": False,
                    "created_by": teacher.user,
                },
            )
            homework_count += 1

        return homework_count, submission_count

    def _seed_materials(self, tenant, teacher, groups):
        group_map = {g.name: g for g in groups}
        count = 0
        for spec in MATERIAL_SPECS:
            group = group_map.get(spec["group"])
            if not group:
                continue
            _, created = TeachingMaterial.objects.update_or_create(
                tenant=tenant,
                group=group,
                title=spec["title"],
                defaults={
                    "teacher": teacher,
                    "course": group.course,
                    "description": spec.get("description", ""),
                    "material_type": spec["material_type"],
                    "link": spec.get("link", ""),
                    "text_content": spec.get("text_content", ""),
                    "topic": spec.get("topic", ""),
                    "level": spec.get("level", ""),
                    "status": spec.get("status", TeachingMaterial.Status.PUBLISHED),
                },
            )
            count += 1
        return count

    def _seed_vocabulary(self, tenant, teacher, groups):
        group_map = {g.name: g for g in groups}
        count = 0
        for spec in VOCABULARY_SPECS:
            group = group_map.get(spec["group"])
            if not group:
                continue
            vocab_list, _ = VocabList.objects.update_or_create(
                tenant=tenant,
                group=group,
                title=spec["title"],
                defaults={
                    "course": group.course,
                    "description": spec.get("description", ""),
                    "level": spec.get("topic", "")[:40],
                    "is_published": spec.get("is_published", True),
                    "created_by": teacher.user,
                },
            )
            if not vocab_list.exams.filter(attempts__isnull=False).exists():
                vocab_list.words.all().delete()
                for index, row in enumerate(spec.get("entries", []), start=1):
                    term, translation = row[0], row[1]
                    example = row[3] if len(row) == 4 else ""
                    VocabWord.objects.create(
                        tenant=tenant,
                        list=vocab_list,
                        term=term,
                        translation=translation,
                        example=example or "",
                        order=index,
                    )
            count += 1
        return count

    def _seed_exams(self, tenant, teacher, groups):
        """One open exam per vocabulary list; most of the group already has a result."""
        group_ids = [group.id for group in groups]
        now = timezone.now()
        exam_count = 0
        attempt_count = 0
        own_titles = [spec["title"] for spec in VOCABULARY_SPECS]
        lists = VocabList.objects.filter(
            tenant=tenant, group_id__in=group_ids, title__in=own_titles
        )
        for vocab_list in lists:
            exam, _ = VocabExam.objects.update_or_create(
                tenant=tenant,
                list=vocab_list,
                group=vocab_list.group,
                title=f"{vocab_list.title} · экзамен",
                defaults={
                    "mode": VocabExam.Mode.MIXED,
                    "direction": VocabExam.Direction.BOTH,
                    "questions_count": min(20, vocab_list.words.count()),
                    "time_limit_sec": 600,
                    "opens_at": now - timedelta(days=1),
                    "closes_at": now + timedelta(days=14),
                    "attempts_allowed": 2,
                    "pass_score": 70,
                    "is_published": True,
                    "opened_notified_at": now,
                    "created_by": teacher.user,
                },
            )
            exam_count += 1
            if exam.attempts.exists():
                continue
            total = exam.questions_count
            students = list(
                Enrollment.objects.filter(
                    tenant=tenant, group=exam.group, status=Enrollment.Status.ACTIVE
                )
                .select_related("student")
                .order_by("student__full_name")
            )
            # Leave the last two students "not started" so the results table shows every state.
            for index, enrollment in enumerate(students[:-2] if len(students) > 2 else students):
                correct = total - (index % 5) * max(1, total // 5)
                correct = max(0, min(total, correct))
                started = now - timedelta(hours=6 + index * 3)
                VocabAttempt.objects.create(
                    tenant=tenant,
                    exam=exam,
                    student=enrollment.student,
                    started_at=started,
                    deadline_at=started + timedelta(seconds=exam.time_limit_sec),
                    finished_at=started + timedelta(minutes=7),
                    status=VocabAttempt.Status.FINISHED,
                    score_percent=round(correct * 100 / total) if total else 0,
                    correct_count=correct,
                    total=total,
                )
                attempt_count += 1
        return exam_count, attempt_count
