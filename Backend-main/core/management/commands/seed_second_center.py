from datetime import datetime, time, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from academics.models import Course, Enrollment, Group, Room
from academics.services import enroll_student
from attendance.models import Attendance
from attendance.services import save_attendance_batch
from billing.models import Invoice, Payment, SubscriptionPlan
from billing.services import create_invoice, create_subscription, record_payment
from core.management.demo_guard import ensure_demo_seed_allowed
from scheduling.models import Lesson, ScheduleRule
from scheduling.services import ScheduleConflict, generate_rule_lessons, save_lesson
from students.models import Student
from tenants.models import Membership, Tenant
from users.models import User, normalize_phone

PHONE = "+998901000001"


class Command(BaseCommand):
    help = (
        "Create a second learning center and attach the demo student +998901000001 "
        "without changing their password."
    )

    def add_arguments(self, parser):
        parser.add_argument("--name", default="Najaf")
        parser.add_argument("--slug", default="najaf")
        parser.add_argument("--phone", default=PHONE)

    @transaction.atomic
    def handle(self, *args, **options):
        ensure_demo_seed_allowed()
        phone = normalize_phone(options["phone"])
        user = User.objects.filter(phone=phone).first()
        if user is None:
            raise CommandError(f"User with phone {phone} not found. Seed Inha first.")

        tenant, created = Tenant.objects.get_or_create(
            slug=options["slug"],
            defaults={"name": options["name"], "timezone": "Asia/Tashkent", "currency": "UZS"},
        )
        if not created and tenant.name != options["name"]:
            tenant.name = options["name"]
            tenant.save(update_fields=["name"])

        owner = self._user(
            email="najaf.owner@example.com",
            password="StrongPass123",
            first_name="Kamola",
            last_name="Ergasheva",
            phone="+998903330001",
        )
        self._membership(tenant, owner, Membership.Role.OWNER)
        teacher_user = self._user(
            email="najaf.teacher@example.com",
            password="StrongPass123",
            first_name="Jasur",
            last_name="Tursunov",
            phone="+998903331111",
        )
        teacher = self._membership(tenant, teacher_user, Membership.Role.TEACHER)

        rooms, groups = self._academics(tenant, teacher)
        student = self._attach_student(tenant, user, groups["sat"], owner)
        classmates = self._classmates(tenant, groups, owner)
        students = [student, *classmates]
        lessons = self._schedule(tenant, groups, rooms, teacher, owner)
        self._attendance(lessons, owner)
        self._billing(tenant, students, owner)

        self._membership(tenant, user, Membership.Role.STUDENT)

        self.stdout.write(self.style.SUCCESS(f"Second center ready: {tenant.name} ({tenant.id})"))
        self.stdout.write(f"Student {phone} is now in Inha and {tenant.name}")
        self.stdout.write("Password is unchanged (phone + first center name).")
        self.stdout.write("Najaf owner: najaf.owner@example.com / StrongPass123")

    def _user(self, *, email, password, first_name, last_name, phone):
        user = User.objects.filter(email=email).first()
        if user is None:
            defaults = {"first_name": first_name, "last_name": last_name, "is_active": True}
            if phone and not User.objects.filter(phone=phone).exists():
                defaults["phone"] = phone
            user = User.objects.create_user(email=email, password=password, **defaults)
        return user

    def _membership(self, tenant, user, role):
        membership, _ = Membership.objects.update_or_create(
            tenant=tenant,
            user=user,
            defaults={"role": role, "is_active": True},
        )
        return membership

    def _academics(self, tenant, teacher):
        sat, _ = Course.objects.get_or_create(
            tenant=tenant, name="SAT Math", defaults={"description": "SAT quantitative"}
        )
        speaking, _ = Course.objects.get_or_create(
            tenant=tenant, name="Speaking Club", defaults={"description": "Oral practice"}
        )
        room_a, _ = Room.objects.get_or_create(
            tenant=tenant, name="B-201", defaults={"capacity": 12}
        )
        room_b, _ = Room.objects.get_or_create(
            tenant=tenant, name="B-202", defaults={"capacity": 10}
        )
        today = timezone.localdate()
        sat_group, _ = Group.objects.update_or_create(
            tenant=tenant,
            name="SAT Evening",
            defaults={
                "course": sat,
                "teacher": teacher,
                "capacity": 10,
                "start_date": today - timedelta(days=20),
                "end_date": today + timedelta(days=70),
                "status": Group.Status.ACTIVE,
            },
        )
        speak_group, _ = Group.objects.update_or_create(
            tenant=tenant,
            name="Speaking Fri",
            defaults={
                "course": speaking,
                "teacher": teacher,
                "capacity": 8,
                "start_date": today - timedelta(days=7),
                "status": Group.Status.ACTIVE,
            },
        )
        return [room_a, room_b], {"sat": sat_group, "speak": speak_group}

    def _attach_student(self, tenant, user, group, actor):
        existing = Student.objects.filter(user=user).first()
        full_name = (
            (existing.full_name if existing else "") or user.get_full_name() or "Алишер Рахимов"
        )
        student, _ = Student.objects.update_or_create(
            tenant=tenant,
            phone=user.phone,
            defaults={
                "full_name": full_name,
                "email": (existing.email if existing else "")
                or user.email
                or "alisher@example.com",
                "status": Student.Status.ACTIVE,
                "user": user,
            },
        )
        if student.user_id != user.id:
            student.user = user
            student.save(update_fields=["user", "updated_at"])
        try:
            enroll_student(student=student, group=group, actor=actor)
        except ValidationError as exc:
            self.stdout.write(f"Enrollment skipped: {exc}")
        return student

    def _classmates(self, tenant, groups, actor):
        specs = [
            ("Нодира Хакимова", "+998904440001", "nodira.najaf@example.com", "sat"),
            ("Умид Собиров", "+998904440002", "umid.najaf@example.com", "speak"),
        ]
        result = []
        for full_name, phone, email, key in specs:
            student, _ = Student.objects.get_or_create(
                tenant=tenant,
                phone=phone,
                defaults={"full_name": full_name, "email": email, "status": Student.Status.ACTIVE},
            )
            try:
                enroll_student(student=student, group=groups[key], actor=actor)
            except ValidationError as exc:
                self.stdout.write(f"Enrollment skipped: {exc}")
            result.append(student)
        return result

    def _schedule(self, tenant, groups, rooms, teacher, actor):
        today = timezone.localdate()
        rules = [
            (groups["sat"], rooms[0], 0, time(17, 0), time(18, 30)),
            (groups["sat"], rooms[0], 3, time(17, 0), time(18, 30)),
            (groups["speak"], rooms[1], 4, time(19, 0), time(20, 0)),
        ]
        for group, room, weekday, starts, ends in rules:
            rule, _ = ScheduleRule.objects.get_or_create(
                tenant=tenant,
                group=group,
                weekday=weekday,
                starts_at=starts,
                defaults={
                    "teacher": teacher,
                    "room": room,
                    "ends_at": ends,
                    "valid_from": today - timedelta(days=14),
                    "valid_until": today + timedelta(days=21),
                    "is_active": True,
                },
            )
            generate_rule_lessons(rule=rule, actor=actor)

        tz = ZoneInfo(tenant.timezone)
        extra_start = timezone.make_aware(
            datetime.combine(today + timedelta(days=2), time(11, 0)), tz
        )
        extra_end = extra_start + timedelta(hours=1, minutes=30)
        if not Lesson.objects.filter(
            tenant=tenant, group=groups["sat"], starts_at=extra_start
        ).exists():
            try:
                save_lesson(
                    tenant=tenant,
                    actor=actor,
                    group=groups["sat"],
                    teacher=teacher,
                    room=rooms[0],
                    starts_at=extra_start,
                    ends_at=extra_end,
                    topic="SAT practice test · ДЗ: 20 задач из Official Guide",
                )
            except (ValidationError, ScheduleConflict) as exc:
                self.stdout.write(f"Lesson skipped: {exc}")

        lessons = list(Lesson.objects.filter(tenant=tenant).order_by("starts_at"))
        topics = {
            "SAT Evening": [
                "Algebra review · ДЗ: Official Guide p. 112",
                "Heart of Algebra · ДЗ: 15 задач",
                "Problem solving · ДЗ: calculator section",
                "Passport to Advanced Math · ДЗ: квадратные уравнения",
            ],
            "Speaking Fri": [
                "Debate: school uniforms · ДЗ: 1-минутный монолог",
                "Pronunciation: th/r · ДЗ: shadowing 5 минут",
                "Storytelling · ДЗ: рассказать weekend",
            ],
        }
        now = timezone.now()
        for index, lesson in enumerate(lessons):
            bank = topics.get(lesson.group.name) or ["Тема урока · ДЗ: повторить"]
            if not lesson.topic:
                lesson.topic = bank[index % len(bank)]
            if lesson.starts_at < now and lesson.status != Lesson.Status.CANCELLED:
                lesson.status = Lesson.Status.COMPLETED
            lesson.save(update_fields=["topic", "status"])
        return lessons

    def _attendance(self, lessons, actor):
        now = timezone.now()
        past = [lesson for lesson in lessons if lesson.starts_at < now][:6]
        statuses = [Attendance.Status.PRESENT, Attendance.Status.LATE, Attendance.Status.PRESENT]
        for index, lesson in enumerate(past):
            enrolled = list(
                Enrollment.objects.filter(
                    tenant=lesson.tenant, group=lesson.group, status=Enrollment.Status.ACTIVE
                ).select_related("student")
            )
            if not enrolled:
                continue
            entries = [
                {
                    "student": item.student,
                    "status": statuses[(index + offset) % len(statuses)],
                    "comment": "",
                }
                for offset, item in enumerate(enrolled)
            ]
            try:
                save_attendance_batch(lesson=lesson, entries=entries, actor=actor)
            except ValidationError as exc:
                self.stdout.write(f"Attendance skipped: {exc}")

    def _billing(self, tenant, students, actor):
        plan, _ = SubscriptionPlan.objects.get_or_create(
            tenant=tenant,
            name="SAT 12 уроков",
            defaults={
                "billing_type": SubscriptionPlan.BillingType.LESSONS,
                "price": Decimal("1500000.00"),
                "currency": tenant.currency,
                "lesson_limit": 12,
                "duration_days": 45,
            },
        )
        today = timezone.localdate()
        student = students[0]
        if not student.subscriptions.exists():
            create_subscription(
                tenant=tenant,
                student=student,
                plan=plan,
                starts_on=today - timedelta(days=5),
                total_lessons=12,
            )
        if not Invoice.objects.filter(tenant=tenant, student=student).exists():
            paid = create_invoice(
                tenant=tenant,
                student=student,
                amount=Decimal("750000.00"),
                due_at=timezone.now() - timedelta(days=1),
                description="SAT предоплата",
            )
            record_payment(
                tenant=tenant,
                invoice=paid,
                amount=Decimal("750000.00"),
                method=Payment.Method.CLICK,
                idempotency_key="najaf-seed-paid-1",
                paid_at=timezone.now() - timedelta(days=3),
                actor=actor,
            )
            create_invoice(
                tenant=tenant,
                student=student,
                amount=Decimal("750000.00"),
                due_at=timezone.now() + timedelta(days=12),
                description="SAT вторая часть",
            )
