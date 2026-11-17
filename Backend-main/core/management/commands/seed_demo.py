from datetime import datetime, time, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from academics.models import Course, Enrollment, Group, Room
from academics.services import enroll_student
from ai.demo_data import seed_ai_demo
from attendance.models import Attendance
from attendance.services import save_attendance_batch
from billing.models import Invoice, Payment, SubscriptionPlan
from billing.services import create_invoice, create_subscription, record_payment
from core.management.demo_guard import demo_student_password, ensure_demo_seed_allowed
from crm.models import Lead, LeadActivity, LeadStage, Tag
from crm.services import convert_lead
from homework.models import Homework, HomeworkAttachment, HomeworkSubmission
from notifications.models import NotificationContact, NotificationTemplate
from notifications.services import queue_notification
from scheduling.models import Lesson, ScheduleRule
from scheduling.services import ScheduleConflict, generate_rule_lessons, save_lesson
from students.models import Guardian, Student, StudentGuardian
from students.services import provision_student_login
from tenants.models import Membership, Tenant
from users.models import User
from vocab.models import VocabExam, VocabList, VocabWord

MATH_WORDS = [
    ("equation", "уравнение", "/ɪˈkweɪʒn/", "Solve the equation for x."),
    ("variable", "переменная", "/ˈveəriəbl/", "x is a variable."),
    ("fraction", "дробь", "/ˈfrækʃn/", "One half is a fraction."),
    ("square root", "квадратный корень", "/skweə ruːt/", "The square root of 9 is 3."),
    ("angle", "угол", "/ˈæŋɡl/", "A right angle is 90 degrees."),
    ("triangle", "треугольник", "/ˈtraɪæŋɡl/", "A triangle has three sides."),
    ("circle", "круг|окружность", "/ˈsɜːkl/", "Draw a circle."),
    ("radius", "радиус", "/ˈreɪdiəs/", "The radius is 5 cm."),
    ("diameter", "диаметр", "/daɪˈæmɪtə/", "The diameter is twice the radius."),
    ("area", "площадь", "/ˈeəriə/", "Find the area of the square."),
    ("perimeter", "периметр", "/pəˈrɪmɪtə/", "The perimeter is 20 cm."),
    ("volume", "объём", "/ˈvɒljuːm/", "The volume of the cube is 27."),
    ("sum", "сумма", "/sʌm/", "The sum of 2 and 3 is 5."),
    ("difference", "разность", "/ˈdɪfrəns/", "The difference is 4."),
    ("product", "произведение", "/ˈprɒdʌkt/", "The product of 3 and 4 is 12."),
    ("quotient", "частное", "/ˈkwəʊʃnt/", "The quotient of 10 and 2 is 5."),
    ("percent", "процент", "/pəˈsent/", "Ten percent of 50 is 5."),
    ("ratio", "отношение|соотношение", "/ˈreɪʃiəʊ/", "The ratio is 2 to 1."),
    ("graph", "график", "/ɡrɑːf/", "Draw the graph of y = 2x."),
    ("function", "функция", "/ˈfʌŋkʃn/", "y = x² is a function."),
    ("parallel", "параллельный", "/ˈpærəlel/", "The lines are parallel."),
    ("perpendicular", "перпендикулярный", "/ˌpɜːpənˈdɪkjələ/", "The lines are perpendicular."),
    ("even number", "чётное число", "/ˈiːvn ˈnʌmbə/", "Four is an even number."),
    ("odd number", "нечётное число", "/ɒd ˈnʌmbə/", "Seven is an odd number."),
    ("prime number", "простое число", "/praɪm ˈnʌmbə/", "Eleven is a prime number."),
    ("decimal", "десятичная дробь", "/ˈdesɪml/", "0.5 is a decimal."),
    ("solution", "решение", "/səˈluːʃn/", "Check your solution."),
    ("coefficient", "коэффициент", "/ˌkəʊɪˈfɪʃnt/", "The coefficient of x is 3."),
    ("inequality", "неравенство", "/ˌɪnɪˈkwɒləti/", "Solve the inequality."),
    ("average", "среднее значение", "/ˈævərɪdʒ/", "The average of 2 and 4 is 3."),
]


class Command(BaseCommand):
    help = "Fill the tenant with demo CRM, academics, schedule, billing, and notifications data."

    def add_arguments(self, parser):
        parser.add_argument("--email", default="owner@example.com")
        parser.add_argument("--password", default="change-me-now")

    @transaction.atomic
    def handle(self, *args, **options):
        ensure_demo_seed_allowed()
        email = options["email"].lower()
        password = options["password"]
        existing = User.objects.filter(email=email).first()
        tenant = None
        if existing:
            membership = Membership.objects.filter(user=existing).select_related("tenant").first()
            if membership:
                tenant = membership.tenant
        if tenant is None:
            tenant = Tenant.objects.order_by("created_at").first()
        if tenant is None:
            tenant = Tenant.objects.create(name="Demo Center", slug="demo")

        first_name = existing.first_name if existing and existing.first_name else "Said"
        last_name = existing.last_name if existing and existing.last_name else "Owner"
        owner = self._user(
            email=email,
            password=password,
            first_name=first_name,
            last_name=last_name,
            phone="998901112233",
        )
        owner_membership = self._membership(tenant, owner, Membership.Role.OWNER)

        teacher_user = self._user(
            email="teacher@example.com",
            password="StrongPass123",
            first_name="Nodira",
            last_name="Karimova",
            phone="998909998877",
        )
        teacher = self._membership(tenant, teacher_user, Membership.Role.TEACHER)
        self._membership(
            tenant,
            self._user(
                email="accountant@example.com",
                password="StrongPass123",
                first_name="Aziz",
                last_name="Rakhimov",
                phone="998907001122",
            ),
            Membership.Role.ACCOUNTANT,
        )
        self._membership(
            tenant,
            self._user(
                email="admin@example.com",
                password="StrongPass123",
                first_name="Malika",
                last_name="Yusupova",
                phone="998905551144",
            ),
            Membership.Role.ADMIN,
        )
        for user in User.objects.filter(memberships__isnull=True):
            self._membership(
                tenant,
                user,
                Membership.Role.OWNER if user.is_superuser else Membership.Role.ADMIN,
            )

        stages = self._stages(tenant)
        tags = self._tags(tenant)
        _courses, rooms, groups = self._academics(tenant, teacher)
        students = self._students(tenant, groups, owner)
        self._leads(tenant, stages, tags, groups, owner_membership, owner)
        self._student_logins(tenant)
        lessons = self._schedule(tenant, groups, rooms, teacher, owner)
        self._attendance(lessons, owner)
        self._billing(tenant, students, owner)
        self._notifications(tenant, students, owner)
        # Yagona AI: students at churn risk (seed_ai_demo adds the math homework too).
        seed_ai_demo(tenant, teacher=teacher, actor=owner, with_homework=False)
        self._learning(tenant, groups, teacher, students)

        self.stdout.write(self.style.SUCCESS(f"Seeded tenant {tenant.name} ({tenant.slug})"))
        self.stdout.write(f"Owner login: {email} / {password}")
        self.stdout.write("Teacher login: teacher@example.com / StrongPass123")
        demo_phone = "+998901000001"
        self.stdout.write(f"Student login: {demo_phone} / {demo_phone}{tenant.name}")

    def _user(self, *, email, password, first_name, last_name, phone):
        phone = f"+{phone}" if phone and not str(phone).startswith("+") else phone
        user = User.objects.filter(email=email).first()
        if user is None:
            defaults = {
                "first_name": first_name,
                "last_name": last_name,
                "is_active": True,
            }
            if phone and not User.objects.filter(phone=phone).exists():
                defaults["phone"] = phone
            user = User.objects.create_user(email=email, password=password, **defaults)
        elif not user.has_usable_password():
            user.set_password(password)
            user.save(update_fields=["password"])
        return user

    def _membership(self, tenant, user, role):
        membership, _ = Membership.objects.update_or_create(
            tenant=tenant,
            user=user,
            defaults={"role": role, "is_active": True},
        )
        return membership

    def _stages(self, tenant):
        specs = [
            ("New", 10, False, False),
            ("Contacted", 20, False, False),
            ("Trial lesson", 30, False, False),
            ("Won", 40, True, False),
            ("Lost", 50, False, True),
        ]
        result = {}
        for name, position, is_won, is_lost in specs:
            stage, _ = LeadStage.objects.update_or_create(
                tenant=tenant,
                position=position,
                defaults={"name": name, "is_won": is_won, "is_lost": is_lost},
            )
            result[name] = stage
        return result

    def _tags(self, tenant):
        created = []
        for name, color in [("hot", "#DC2626"), ("instagram", "#DB2777"), ("trial", "#2563EB")]:
            tag, _ = Tag.objects.get_or_create(tenant=tenant, name=name, defaults={"color": color})
            created.append(tag)
        return created

    def _academics(self, tenant, teacher):
        math, _ = Course.objects.get_or_create(
            tenant=tenant, name="Математика", defaults={"description": "5-9 классы"}
        )
        english, _ = Course.objects.get_or_create(
            tenant=tenant, name="Английский", defaults={"description": "General English"}
        )
        ielts, _ = Course.objects.get_or_create(
            tenant=tenant, name="IELTS", defaults={"description": "Academic prep"}
        )
        room_a, _ = Room.objects.get_or_create(
            tenant=tenant, name="A-101", defaults={"capacity": 14}
        )
        room_b, _ = Room.objects.get_or_create(
            tenant=tenant, name="A-102", defaults={"capacity": 12}
        )
        online, _ = Room.objects.get_or_create(
            tenant=tenant, name="Online", defaults={"capacity": 20}
        )
        today = timezone.localdate()
        math_group, _ = Group.objects.update_or_create(
            tenant=tenant,
            name="Math A",
            defaults={
                "course": math,
                "teacher": teacher,
                "capacity": 12,
                "start_date": today - timedelta(days=30),
                "end_date": today + timedelta(days=60),
                "status": Group.Status.ACTIVE,
            },
        )
        eng_group, _ = Group.objects.update_or_create(
            tenant=tenant,
            name="English B1",
            defaults={
                "course": english,
                "teacher": teacher,
                "capacity": 10,
                "start_date": today - timedelta(days=14),
                "end_date": today + timedelta(days=90),
                "status": Group.Status.ACTIVE,
            },
        )
        ielts_group, _ = Group.objects.update_or_create(
            tenant=tenant,
            name="IELTS Weekend",
            defaults={
                "course": ielts,
                "teacher": teacher,
                "capacity": 8,
                "start_date": today,
                "status": Group.Status.PLANNED,
            },
        )
        return (
            [math, english, ielts],
            [room_a, room_b, online],
            {"math": math_group, "english": eng_group, "ielts": ielts_group},
        )

    def _students(self, tenant, groups, actor):
        specs = [
            ("Алишер Рахимов", "998901000001", "alisher@example.com", "math"),
            ("Дилноза Ахмедова", "998901000002", "dilnoza@example.com", "math"),
            ("Жавохир Саидов", "998901000003", "javohir@example.com", "english"),
            ("Сабина Юсупова", "998901000004", "sabina@example.com", "english"),
            ("Мухаммад Кодиров", "998901000005", "muhammad@example.com", "math"),
            ("Нигора Исмаилова", "998901000006", "nigora@example.com", "ielts"),
        ]
        students = []
        for full_name, phone, email, group_key in specs:
            student, _ = Student.objects.get_or_create(
                tenant=tenant,
                phone=f"+{phone}",
                defaults={"full_name": full_name, "email": email, "status": Student.Status.ACTIVE},
            )
            try:
                enroll_student(student=student, group=groups[group_key], actor=actor)
            except ValidationError as exc:
                self.stdout.write(f"Enrollment skipped: {exc}")
            students.append(student)

        guardian, _ = Guardian.objects.get_or_create(
            tenant=tenant,
            phone="+998901000101",
            defaults={"full_name": "Гулнора Рахимова", "email": "parent@example.com"},
        )
        StudentGuardian.objects.get_or_create(
            tenant=tenant,
            student=students[0],
            guardian=guardian,
            defaults={"relationship": "mother", "is_primary": True},
        )
        return students

    def _student_logins(self, tenant):
        students = Student.objects.filter(tenant=tenant).exclude(phone__isnull=True)
        for student in students.exclude(phone=""):
            if student.user_id:
                Membership.objects.update_or_create(
                    tenant=tenant,
                    user=student.user,
                    defaults={"role": Membership.Role.STUDENT, "is_active": True},
                )
                continue
            try:
                provision_student_login(student, demo_student_password(student))
            except ValidationError as exc:
                self.stdout.write(f"Student login skipped: {exc}")

    def _leads(self, tenant, stages, tags, groups, owner_membership, actor):
        open_leads = [
            ("Камрон Ибрагимов", "998902000001", "instagram", "New", "Интересуется математикой"),
            ("Лола Хасанова", "998902000002", "telegram", "Contacted", "Ждёт пробный урок"),
            ("Бехзод Тошматов", "998902000003", "website", "Trial lesson", "Пробный в субботу"),
            ("Мадина Эргашева", "998902000004", "other", "Lost", "Уехала в другой город"),
        ]
        for full_name, phone, source, stage_name, notes in open_leads:
            lead, created = Lead.objects.get_or_create(
                tenant=tenant,
                phone=f"+{phone}",
                defaults={
                    "full_name": full_name,
                    "source": source,
                    "stage": stages[stage_name],
                    "assigned_to": owner_membership,
                    "notes": notes,
                    "lost_reason": "relocated" if stage_name == "Lost" else "",
                },
            )
            if created:
                lead.tags.set(tags[:2] if source == "instagram" else tags[1:2])
                LeadActivity.objects.create(
                    tenant=tenant,
                    lead=lead,
                    kind=LeadActivity.Kind.NOTE,
                    content=notes,
                    occurred_at=timezone.now(),
                    created_by=actor,
                )

        convert_specs = [
            ("Ойбек Назаров", "998902000010", groups["math"]),
            ("Шахзода Алиева", "998902000011", groups["english"]),
        ]
        for full_name, phone, group in convert_specs:
            lead, _ = Lead.objects.get_or_create(
                tenant=tenant,
                phone=f"+{phone}",
                defaults={
                    "full_name": full_name,
                    "source": Lead.Source.MANUAL,
                    "stage": stages["New"],
                    "assigned_to": owner_membership,
                },
            )
            if not lead.converted_student_id:
                convert_lead(lead=lead, actor=actor, group=group)

    def _schedule(self, tenant, groups, rooms, teacher, actor):
        today = timezone.localdate()
        rules = [
            (groups["math"], rooms[0], 0, time(16, 0), time(17, 30)),
            (groups["math"], rooms[0], 2, time(16, 0), time(17, 30)),
            (groups["english"], rooms[1], 1, time(18, 0), time(19, 0)),
            (groups["english"], rooms[1], 3, time(18, 0), time(19, 0)),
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
                    "valid_from": today - timedelta(days=21),
                    "valid_until": today + timedelta(days=21),
                    "is_active": True,
                },
            )
            generate_rule_lessons(rule=rule, actor=actor)

        tz = ZoneInfo(tenant.timezone)
        extra_start = timezone.make_aware(
            datetime.combine(today + timedelta(days=1), time(10, 0)), tz
        )
        extra_end = extra_start + timedelta(hours=1)
        existing = Lesson.objects.filter(
            tenant=tenant, group=groups["ielts"], starts_at=extra_start
        ).first()
        if existing is None:
            try:
                save_lesson(
                    tenant=tenant,
                    actor=actor,
                    group=groups["ielts"],
                    teacher=teacher,
                    room=rooms[2],
                    starts_at=extra_start,
                    ends_at=extra_end,
                    topic="IELTS intro",
                )
            except (ValidationError, ScheduleConflict) as exc:
                self.stdout.write(f"Lesson skipped: {exc}")
        lessons = list(Lesson.objects.filter(tenant=tenant).order_by("starts_at"))
        self._homework_topics(lessons)
        return lessons

    def _homework_topics(self, lessons):
        topics = {
            "Math A": [
                "Линейные уравнения · ДЗ: учебник стр. 24 №1–10",
                "Квадратные уравнения · ДЗ: стр. 48 №5–12",
                "Системы уравнений · ДЗ: рабочая тетрадь №3–8",
                "Функции и графики · ДЗ: построить y=x² и y=2x",
                "Проценты · ДЗ: задачи 14–20",
                "Геометрия: треугольники · ДЗ: доказать признаки равенства",
            ],
            "English B1": [
                "Present Simple vs Continuous · ДЗ: workbook p. 18",
                "Past Simple · ДЗ: 10 предложений о вчерашнем дне",
                "Present Perfect · ДЗ: p. 22 ex. 3–5",
                "Vocabulary: school · ДЗ: выучить 15 слов",
                "Reading: short story · ДЗ: ответить на 6 вопросов",
                "Speaking: daily routine · ДЗ: записать 1 минуту аудио",
            ],
            "IELTS Weekend": [
                "IELTS intro · ДЗ: ознакомиться с форматом Writing Task 1",
                "Writing Task 1 graphs · ДЗ: описать 1 график (150 слов)",
                "Reading matching headings · ДЗ: Cambridge 16 Test 1",
            ],
        }
        now = timezone.now()
        for index, lesson in enumerate(lessons):
            bank = topics.get(lesson.group.name) or [
                f"{lesson.group.name}: тема урока · ДЗ: повторить конспект"
            ]
            lesson.topic = bank[index % len(bank)]
            if lesson.starts_at < now and lesson.status != Lesson.Status.CANCELLED:
                lesson.status = Lesson.Status.COMPLETED
            lesson.save(update_fields=["topic", "status"])

    def _attendance(self, lessons, actor):
        now = timezone.now()
        past = [lesson for lesson in lessons if lesson.starts_at < now][:8]
        statuses = [
            Attendance.Status.PRESENT,
            Attendance.Status.LATE,
            Attendance.Status.PRESENT,
            Attendance.Status.ABSENT,
            Attendance.Status.EXCUSED,
        ]
        for index, lesson in enumerate(past):
            enrolled = list(
                Enrollment.objects.filter(
                    tenant=lesson.tenant,
                    group=lesson.group,
                    status=Enrollment.Status.ACTIVE,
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

    def _learning(self, tenant, groups, teacher, students):
        """Homework in every state plus a 30-word list with an open exam for the demo student.

        Publication/notification stamps are set directly so re-seeding never spams students.
        """
        now = timezone.now()
        group = groups["math"]
        demo_student = students[0]
        specs = [
            {
                "title": "Линейные уравнения: №1–10",
                "description": "Решите номера 1–10 на стр. 24. Запишите ход решения.",
                "due_at": now - timedelta(days=5),
                "max_score": 10,
                "allow_late": True,
                "allow_resubmit": False,
                "state": "graded",
            },
            {
                "title": "Квадратные уравнения: дискриминант",
                "description": (
                    "Решите №5–12 на стр. 48. Можно сфотографировать тетрадь "
                    "или прикрепить PDF. Объясните голосом решение №12."
                ),
                "due_at": now + timedelta(days=2),
                "max_score": 10,
                "allow_late": True,
                "allow_resubmit": True,
                "state": "active",
            },
            {
                "title": "Системы уравнений: рабочая тетрадь",
                "description": "Рабочая тетрадь, задания №3–8.",
                "due_at": now - timedelta(days=1),
                "max_score": 5,
                "allow_late": True,
                "allow_resubmit": False,
                "state": "overdue",
            },
        ]
        for spec in specs:
            state = spec.pop("state")
            homework, created = Homework.objects.get_or_create(
                tenant=tenant,
                group=group,
                title=spec["title"],
                defaults={
                    **spec,
                    "is_published": True,
                    "published_at": now,
                    "reminded_at": now,
                    "created_by": teacher.user,
                },
            )
            if created and state == "active":
                HomeworkAttachment.objects.create(
                    tenant=tenant,
                    homework=homework,
                    title="Видеоразбор: дискриминант",
                    url="https://www.youtube.com/results?search_query=discriminant",
                )
            if state == "graded":
                HomeworkSubmission.objects.get_or_create(
                    tenant=tenant,
                    homework=homework,
                    student=demo_student,
                    defaults={
                        "status": HomeworkSubmission.Status.GRADED,
                        "text": "1) x = 3; 2) x = -2; 3) x = 0.5; … 10) x = 7",
                        "submitted_at": spec["due_at"] - timedelta(days=1),
                        "attempt": 1,
                        "score": 9,
                        "feedback": "Хорошо! В №7 потерян знак минус — проверьте перенос.",
                        "graded_by": teacher.user,
                        "graded_at": spec["due_at"] + timedelta(days=1),
                    },
                )

        vocab_list, _ = VocabList.objects.get_or_create(
            tenant=tenant,
            title="Math in English",
            defaults={
                "course": group.course,
                "group": group,
                "level": "A2",
                "description": "Основные математические термины на английском.",
                "is_published": True,
                "created_by": teacher.user,
            },
        )
        for order, (term, translation, transcription, example) in enumerate(MATH_WORDS, 1):
            VocabWord.objects.get_or_create(
                tenant=tenant,
                list=vocab_list,
                term=term,
                defaults={
                    "translation": translation,
                    "transcription": transcription,
                    "example": example,
                    "order": order,
                },
            )
        VocabExam.objects.get_or_create(
            tenant=tenant,
            list=vocab_list,
            group=group,
            title="Math in English · экзамен 1",
            defaults={
                "mode": VocabExam.Mode.MIXED,
                "direction": VocabExam.Direction.BOTH,
                "questions_count": 20,
                "time_limit_sec": 600,
                "opens_at": now - timedelta(hours=1),
                "closes_at": now + timedelta(days=14),
                "attempts_allowed": 3,
                "pass_score": 70,
                "shuffle": True,
                "is_published": True,
                "opened_notified_at": now,
                "created_by": teacher.user,
            },
        )

    def _billing(self, tenant, students, actor):
        lessons_plan, _ = SubscriptionPlan.objects.get_or_create(
            tenant=tenant,
            name="8 уроков",
            defaults={
                "billing_type": SubscriptionPlan.BillingType.LESSONS,
                "price": Decimal("800000.00"),
                "currency": tenant.currency,
                "lesson_limit": 8,
                "duration_days": 30,
            },
        )
        monthly_plan, _ = SubscriptionPlan.objects.get_or_create(
            tenant=tenant,
            name="Месячный",
            defaults={
                "billing_type": SubscriptionPlan.BillingType.MONTHLY,
                "price": Decimal("1200000.00"),
                "currency": tenant.currency,
                "duration_days": 30,
            },
        )
        today = timezone.localdate()
        for student in students[:4]:
            if not student.subscriptions.exists():
                create_subscription(
                    tenant=tenant,
                    student=student,
                    plan=lessons_plan,
                    starts_on=today - timedelta(days=10),
                    total_lessons=8,
                )

        billed = students[0]
        if not Invoice.objects.filter(tenant=tenant, student=billed).exists():
            paid = create_invoice(
                tenant=tenant,
                student=billed,
                amount=Decimal("800000.00"),
                due_at=timezone.now() - timedelta(days=2),
                description="Пакет 8 уроков",
            )
            record_payment(
                tenant=tenant,
                invoice=paid,
                amount=Decimal("800000.00"),
                method=Payment.Method.CASH,
                idempotency_key="seed-paid-1",
                paid_at=timezone.now() - timedelta(days=5),
                actor=actor,
                note="Оплата на стойке",
            )
            partial = create_invoice(
                tenant=tenant,
                student=students[1],
                amount=Decimal("800000.00"),
                due_at=timezone.now() + timedelta(days=5),
                description="Пакет 8 уроков",
            )
            record_payment(
                tenant=tenant,
                invoice=partial,
                amount=Decimal("300000.00"),
                method=Payment.Method.CLICK,
                idempotency_key="seed-partial-1",
                paid_at=timezone.now() - timedelta(days=1),
                actor=actor,
            )
            create_invoice(
                tenant=tenant,
                student=students[2],
                amount=Decimal("1200000.00"),
                due_at=timezone.now() - timedelta(days=4),
                description="Месячный абонемент",
            )
            create_invoice(
                tenant=tenant,
                student=students[3],
                amount=Decimal("500000.00"),
                due_at=timezone.now() + timedelta(days=10),
                description="Пробный пакет",
            )
        return monthly_plan

    def _notifications(self, tenant, students, actor):
        template, _ = NotificationTemplate.objects.get_or_create(
            tenant=tenant,
            key="lesson-reminder",
            defaults={"body": "Напоминание: урок {topic} завтра в {time}."},
        )
        payment_template, _ = NotificationTemplate.objects.get_or_create(
            tenant=tenant,
            key="payment-received",
            defaults={"body": "Оплата получена. Спасибо!"},
        )
        for student in students[:3]:
            contact, _ = NotificationContact.objects.get_or_create(
                tenant=tenant,
                student=student,
                kind=NotificationContact.Kind.TELEGRAM,
                defaults={
                    "address": f"tg-{student.phone[-7:]}",
                    "is_verified": True,
                    "is_active": True,
                    "verified_at": timezone.now(),
                    "guardian": None,
                },
            )
            if not contact.messages.exists():
                try:
                    queue_notification(
                        contact=contact,
                        template=template,
                        context={"topic": "Math A", "time": "16:00"},
                    )
                except ValidationError as exc:
                    self.stdout.write(f"Notification skipped: {exc}")
        return payment_template
