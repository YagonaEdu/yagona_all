"""Fill the database with rich demo data: 5 centers, 100 students, groups, CRM, billing."""

from datetime import date, time, timedelta
from decimal import Decimal

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from academics.models import Course, Enrollment, Group, Room
from academics.services import enroll_student
from attendance.models import Attendance
from attendance.services import save_attendance_batch
from billing.models import Invoice, Payment, SubscriptionPlan
from billing.services import create_invoice, create_subscription, record_payment
from core.management.demo_guard import demo_student_password, ensure_demo_seed_allowed
from crm.models import Lead, LeadActivity, LeadStage, Tag
from crm.services import convert_lead
from notifications.models import NotificationContact, NotificationTemplate
from notifications.services import queue_notification
from scheduling.models import Lesson, ScheduleRule
from scheduling.services import ScheduleConflict, generate_rule_lessons
from students.models import Guardian, Student, StudentGuardian
from students.services import provision_guardian_login, provision_student_login
from tenants.models import Membership, SalaryRecord, Tenant
from users.models import User

FIRST_NAMES = [
    "Алишер",
    "Дилноза",
    "Жавохир",
    "Сабина",
    "Мухаммад",
    "Нигора",
    "Ойбек",
    "Шахзода",
    "Камрон",
    "Лола",
    "Бехзод",
    "Мадина",
    "Умид",
    "Нодира",
    "Фарход",
    "Зухра",
    "Ислом",
    "Муниса",
    "Сардор",
    "Диёра",
    "Жасур",
    "Камола",
    "Руслан",
    "Азиза",
    "Тимур",
    "Гулнора",
    "Бахтиёр",
    "Севинч",
    "Даврон",
    "Ясмина",
]
LAST_NAMES = [
    "Рахимов",
    "Ахмедова",
    "Саидов",
    "Юсупова",
    "Кодиров",
    "Исмаилова",
    "Назаров",
    "Алиева",
    "Ибрагимов",
    "Хасанова",
    "Тошматов",
    "Эргашева",
    "Собиров",
    "Хакимова",
    "Усманов",
    "Каримова",
    "Турсунов",
    "Рахматова",
    "Азизов",
    "Мирзаева",
    "Холматов",
    "Нурматова",
    "Гафуров",
    "Шарипова",
    "Исаков",
    "Очилова",
    "Пулатов",
    "Вахидова",
]

CENTERS = [
    {
        "name": "Inha Academy",
        "slug": "inha",
        "short_name": "Inha",
        "city": "Ташкент",
        "primary_color": "#1D4ED8",
        "secondary_color": "#0F766E",
        "contact_phone": "+998711234567",
        "contact_email": "hello@inha.example.com",
        "telegram": "@inha_academy",
        "director_name": "Said Owner",
        "plan": Tenant.Plan.BUSINESS,
        "courses": [
            ("Математика", "5-9 классы", "800000"),
            ("Английский", "General English", "900000"),
            ("IELTS", "Academic prep", "1500000"),
            ("Python", "Основы программирования", "1200000"),
        ],
        "rooms": [("A-101", 16), ("A-102", 14), ("A-103", 12), ("Online", 25)],
        "groups": [
            ("Math A", "Математика", 0, 16, time(16, 0), time(17, 30), [0, 2]),
            ("English B1", "Английский", 0, 14, time(18, 0), time(19, 0), [1, 3]),
            ("IELTS Weekend", "IELTS", 1, 12, time(10, 0), time(12, 0), [5]),
            ("Python Starters", "Python", 1, 12, time(15, 0), time(16, 30), [2, 4]),
        ],
    },
    {
        "name": "Najaf Education",
        "slug": "najaf",
        "short_name": "Najaf",
        "city": "Самарканд",
        "primary_color": "#B45309",
        "secondary_color": "#047857",
        "contact_phone": "+998662234567",
        "contact_email": "info@najaf.example.com",
        "telegram": "@najaf_edu",
        "director_name": "Kamola Ergasheva",
        "plan": Tenant.Plan.BUSINESS,
        "courses": [
            ("SAT Math", "SAT quantitative", "1500000"),
            ("Speaking Club", "Oral practice", "700000"),
            ("Английский", "General English", "850000"),
            ("Математика", "Школьная программа", "750000"),
        ],
        "rooms": [("B-201", 14), ("B-202", 12), ("B-203", 12), ("Hall", 30)],
        "groups": [
            ("SAT Evening", "SAT Math", 0, 14, time(17, 0), time(18, 30), [0, 3]),
            ("Speaking Fri", "Speaking Club", 0, 12, time(19, 0), time(20, 0), [4]),
            ("English Kids", "Английский", 1, 14, time(16, 0), time(17, 0), [1, 3]),
            ("Math Boost", "Математика", 1, 12, time(15, 0), time(16, 30), [2, 5]),
        ],
    },
    {
        "name": "Cambridge Kids",
        "slug": "cambridge-kids",
        "short_name": "Cambridge",
        "city": "Бухара",
        "primary_color": "#9F1239",
        "secondary_color": "#0369A1",
        "contact_phone": "+998652345678",
        "contact_email": "hi@cambridgekids.example.com",
        "telegram": "@cambridge_kids",
        "director_name": "Malika Yusupova",
        "plan": Tenant.Plan.START,
        "courses": [
            ("Kids English", "Ages 7-12", "600000"),
            ("Phonics", "Letter sounds", "500000"),
            ("Math Fun", "Начальная математика", "550000"),
            ("Art Club", "Творчество", "450000"),
        ],
        "rooms": [("C-1", 12), ("C-2", 10), ("C-3", 10), ("Studio", 18)],
        "groups": [
            ("Kids A1", "Kids English", 0, 12, time(10, 0), time(11, 0), [0, 2, 4]),
            ("Phonics Blue", "Phonics", 0, 10, time(11, 30), time(12, 30), [1, 3]),
            ("Math Fun 2", "Math Fun", 1, 12, time(15, 0), time(16, 0), [0, 3]),
            ("Art Saturday", "Art Club", 1, 14, time(11, 0), time(12, 30), [5]),
        ],
    },
    {
        "name": "Smart English",
        "slug": "smart-english",
        "short_name": "Smart",
        "city": "Фергана",
        "primary_color": "#15803D",
        "secondary_color": "#1E40AF",
        "contact_phone": "+998732456789",
        "contact_email": "team@smartenglish.example.com",
        "telegram": "@smart_english",
        "director_name": "Aziz Rakhimov",
        "plan": Tenant.Plan.BUSINESS,
        "courses": [
            ("General English", "A1-B2", "900000"),
            ("IELTS", "Band 6.5+", "1400000"),
            ("Business English", "Office English", "1100000"),
            ("Conversation", "Speaking practice", "650000"),
        ],
        "rooms": [("S-101", 15), ("S-102", 12), ("S-103", 12), ("Zoom Room", 20)],
        "groups": [
            ("GE Intermediate", "General English", 0, 15, time(18, 0), time(19, 30), [0, 2]),
            ("IELTS Intensive", "IELTS", 0, 12, time(19, 30), time(21, 0), [1, 3]),
            ("Business Tue", "Business English", 1, 12, time(17, 0), time(18, 0), [1]),
            ("Talk Club", "Conversation", 1, 14, time(20, 0), time(21, 0), [4]),
        ],
    },
    {
        "name": "Algoritm IT",
        "slug": "algoritm",
        "short_name": "Algoritm",
        "city": "Андижан",
        "primary_color": "#6D28D9",
        "secondary_color": "#0E7490",
        "contact_phone": "+998742567890",
        "contact_email": "code@algoritm.example.com",
        "telegram": "@algoritm_it",
        "director_name": "Jasur Tursunov",
        "plan": Tenant.Plan.START,
        "courses": [
            ("Python", "Backend basics", "1300000"),
            ("Web Dev", "HTML/CSS/JS", "1200000"),
            ("Scratch", "Kids coding", "500000"),
            ("Algorithms", "Olympiad prep", "1000000"),
        ],
        "rooms": [("Lab-1", 16), ("Lab-2", 14), ("Lab-3", 12), ("Cowork", 20)],
        "groups": [
            ("Python Jr", "Python", 0, 14, time(16, 0), time(17, 30), [0, 2]),
            ("Web Bootcamp", "Web Dev", 0, 14, time(18, 0), time(19, 30), [1, 3]),
            ("Scratch Kids", "Scratch", 1, 12, time(15, 0), time(16, 0), [2, 4]),
            ("Algo Night", "Algorithms", 1, 12, time(19, 30), time(21, 0), [4]),
        ],
    },
]

STUDENTS_PER_CENTER = 20
DEFAULT_PASSWORD = "StrongPass123"


class Command(BaseCommand):
    help = "Seed 5 learning centers with ~100 students, groups, CRM, schedule, billing."

    def add_arguments(self, parser):
        parser.add_argument("--students-per-center", type=int, default=STUDENTS_PER_CENTER)
        parser.add_argument("--password", default=DEFAULT_PASSWORD)

    def handle(self, *args, **options):
        ensure_demo_seed_allowed()
        per_center = max(4, options["students_per_center"])
        password = options["password"]
        total_students = 0

        for index, spec in enumerate(CENTERS, start=1):
            with transaction.atomic():
                count = self._seed_center(index, spec, per_center, password)
            total_students += count
            self.stdout.write(self.style.SUCCESS(f"OK {spec['name']}: {count} students"))

        self.stdout.write("")
        self.stdout.write(
            self.style.SUCCESS(f"Done: {len(CENTERS)} centers, {total_students} students")
        )
        self.stdout.write("")
        self.stdout.write("Staff logins (password for all staff: StrongPass123):")
        for spec in CENTERS:
            slug = spec["slug"]
            self.stdout.write(f"  {spec['name']}: owner@{slug}.example.com / {password}")
        self.stdout.write("")
        self.stdout.write("Student login: phone + center name, e.g. +998711000001Inha Academy")
        self.stdout.write(f"Parent login: the parent's phone / {password}")

    def _seed_center(self, index, spec, per_center, password):
        today = timezone.localdate()
        tenant, _ = Tenant.objects.update_or_create(
            slug=spec["slug"],
            defaults={
                "name": spec["name"],
                "short_name": spec["short_name"],
                "description": f"Демо учебный центр в г. {spec['city']}",
                "timezone": "Asia/Tashkent",
                "currency": "UZS",
                "language": "ru",
                "is_active": True,
                "plan": spec["plan"],
                "billing_cycle": Tenant.BillingCycle.YEARLY,
                "monthly_price": Decimal("2500000.00"),
                "licensed_from": today - timedelta(days=90),
                "licensed_until": today + timedelta(days=275),
                "includes_crm": True,
                "includes_app": True,
                "primary_color": spec["primary_color"],
                "secondary_color": spec["secondary_color"],
                "legal_name": f"ООО «{spec['name']}»",
                "legal_address": f"г. {spec['city']}, ул. Демо, 1",
                "city": spec["city"],
                "contact_phone": spec["contact_phone"],
                "contact_email": spec["contact_email"],
                "telegram": spec["telegram"],
                "website": f"https://{spec['slug']}.example.com",
                "stir": f"30{index:08d}",
                "director_name": spec["director_name"],
                "contract_number": f"CTR-{index:03d}/2026",
                "contract_signed_on": today - timedelta(days=100),
                "center_settings": {
                    "lesson_duration_min": 90,
                    "attendance_grace_min": 10,
                    "currency_symbol": "сум",
                },
            },
        )

        owner = self._user(
            email=f"owner@{spec['slug']}.example.com",
            password=password,
            first_name=spec["director_name"].split()[0],
            last_name=spec["director_name"].split()[-1],
            phone=f"+99870{index}000001",
        )
        owner_m = self._membership(
            tenant,
            owner,
            Membership.Role.OWNER,
            position="Директор",
            payment_type=Membership.PaymentType.FIXED,
            salary_rate=Decimal("8000000"),
        )
        admin = self._user(
            email=f"admin@{spec['slug']}.example.com",
            password=password,
            first_name="Малика",
            last_name="Админова",
            phone=f"+99870{index}000002",
        )
        self._membership(
            tenant,
            admin,
            Membership.Role.ADMIN,
            position="Администратор",
            payment_type=Membership.PaymentType.FIXED,
            salary_rate=Decimal("4500000"),
        )
        accountant = self._user(
            email=f"accountant@{spec['slug']}.example.com",
            password=password,
            first_name="Азиз",
            last_name="Бухгалтеров",
            phone=f"+99870{index}000003",
        )
        self._membership(
            tenant,
            accountant,
            Membership.Role.ACCOUNTANT,
            position="Бухгалтер",
            payment_type=Membership.PaymentType.FIXED,
            salary_rate=Decimal("4000000"),
        )

        teachers = []
        teacher_names = [
            ("Нодира", "Каримова"),
            ("Жасур", "Турсунов"),
            ("Севинч", "Рахматова"),
        ]
        for t_i, (fn, ln) in enumerate(teacher_names, start=1):
            user = self._user(
                email=f"teacher{t_i}@{spec['slug']}.example.com",
                password=password,
                first_name=fn,
                last_name=ln,
                phone=f"+99870{index}1{t_i:05d}",
            )
            membership = self._membership(
                tenant,
                user,
                Membership.Role.TEACHER,
                position="Преподаватель",
                payment_type=Membership.PaymentType.PER_LESSON,
                salary_rate=Decimal("150000"),
            )
            teachers.append(membership)

        self._salary(tenant, [owner_m, *teachers[:2]])

        stages = self._stages(tenant)
        tags = self._tags(tenant)
        courses = self._courses(tenant, spec["courses"])
        rooms = self._rooms(tenant, spec["rooms"])
        groups = self._groups(tenant, spec["groups"], courses, teachers, today)

        students = self._students(tenant, index, groups, owner, per_center)
        self._guardians(tenant, index, students)
        self._leads(tenant, index, stages, tags, groups, owner_m, owner)
        self._student_logins(tenant, students)
        self._parent_logins(tenant, password)
        lessons = self._schedule(tenant, groups, rooms, teachers, owner, today)
        self._attendance(lessons, owner)
        self._billing(tenant, students, owner, index)
        self._notifications(tenant, students)

        return len(students)

    def _user(self, *, email, password, first_name, last_name, phone):
        user = User.objects.filter(email=email).first()
        if user is None:
            defaults = {"first_name": first_name, "last_name": last_name, "is_active": True}
            if phone and not User.objects.filter(phone=phone).exists():
                defaults["phone"] = phone
            user = User.objects.create_user(email=email, password=password, **defaults)
        else:
            changed = False
            if not user.has_usable_password():
                user.set_password(password)
                changed = True
            if first_name and user.first_name != first_name:
                user.first_name = first_name
                changed = True
            if last_name and user.last_name != last_name:
                user.last_name = last_name
                changed = True
            if changed:
                user.save()
        return user

    def _membership(
        self,
        tenant,
        user,
        role,
        *,
        position="",
        payment_type="",
        salary_rate=Decimal("0"),
    ):
        membership, _ = Membership.objects.update_or_create(
            tenant=tenant,
            user=user,
            defaults={
                "role": role,
                "is_active": True,
                "position": position,
                "hired_on": timezone.localdate() - timedelta(days=120),
                "payment_type": payment_type,
                "salary_rate": salary_rate,
            },
        )
        return membership

    def _salary(self, tenant, memberships):
        period = timezone.localdate().replace(day=1)
        for membership in memberships:
            amount = membership.salary_rate or Decimal("0")
            if amount <= 0:
                continue
            SalaryRecord.objects.update_or_create(
                membership=membership,
                period=period,
                defaults={
                    "tenant": tenant,
                    "accrued_amount": amount,
                    "paid_amount": amount
                    if membership.role == Membership.Role.OWNER
                    else Decimal("0"),
                    "paid_at": timezone.now() - timedelta(days=3)
                    if membership.role == Membership.Role.OWNER
                    else None,
                    "status": SalaryRecord.Status.PAID
                    if membership.role == Membership.Role.OWNER
                    else SalaryRecord.Status.UNPAID,
                    "notes": "Демо начисление",
                },
            )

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
        for name, color in [
            ("hot", "#DC2626"),
            ("instagram", "#DB2777"),
            ("trial", "#2563EB"),
            ("referral", "#059669"),
        ]:
            tag, _ = Tag.objects.get_or_create(tenant=tenant, name=name, defaults={"color": color})
            created.append(tag)
        return created

    def _courses(self, tenant, specs):
        result = {}
        for name, description, price in specs:
            course, _ = Course.objects.update_or_create(
                tenant=tenant,
                name=name,
                defaults={
                    "description": description,
                    "price": Decimal(price),
                    "currency": tenant.currency,
                    "is_active": True,
                },
            )
            result[name] = course
        return result

    def _rooms(self, tenant, specs):
        rooms = []
        for name, capacity in specs:
            room, _ = Room.objects.update_or_create(
                tenant=tenant,
                name=name,
                defaults={"capacity": capacity, "is_active": True},
            )
            rooms.append(room)
        return rooms

    def _groups(self, tenant, specs, courses, teachers, today):
        groups = []
        for g_i, (name, course_name, teacher_idx, capacity, starts, ends, weekdays) in enumerate(
            specs
        ):
            teacher = teachers[teacher_idx % len(teachers)]
            group, _ = Group.objects.update_or_create(
                tenant=tenant,
                name=name,
                defaults={
                    "course": courses[course_name],
                    "teacher": teacher,
                    "capacity": capacity,
                    "start_date": today - timedelta(days=45),
                    "end_date": today + timedelta(days=120),
                    "status": Group.Status.ACTIVE,
                },
            )
            group._seed_starts = starts
            group._seed_ends = ends
            group._seed_weekdays = weekdays
            group._seed_teacher = teacher
            group._seed_room_idx = g_i
            groups.append(group)
        return groups

    def _students(self, tenant, center_index, groups, actor, count):
        students = []
        for i in range(count):
            first = FIRST_NAMES[i % len(FIRST_NAMES)]
            last = LAST_NAMES[(i + center_index) % len(LAST_NAMES)]
            full_name = f"{first} {last}"
            phone = f"+99871{center_index}{i + 1:06d}"
            email = f"student{center_index:02d}{i + 1:02d}@demo.example.com"
            status = Student.Status.ACTIVE if i % 17 else Student.Status.INACTIVE
            student, _ = Student.objects.update_or_create(
                tenant=tenant,
                phone=phone,
                defaults={
                    "full_name": full_name,
                    "email": email,
                    "status": status,
                    "birth_date": date(2010 + (i % 8), (i % 12) + 1, (i % 27) + 1),
                    "notes": "Демо ученик" if i % 5 == 0 else "",
                },
            )
            if status == Student.Status.ACTIVE:
                group = groups[i % len(groups)]
                try:
                    enroll_student(student=student, group=group, actor=actor)
                except ValidationError:
                    Enrollment.objects.update_or_create(
                        tenant=tenant,
                        student=student,
                        group=group,
                        defaults={
                            "status": Enrollment.Status.ACTIVE,
                            "joined_at": timezone.localdate() - timedelta(days=20 + i % 10),
                        },
                    )
                # second group for every 4th student
                if i % 4 == 0 and len(groups) > 1:
                    other = groups[(i + 1) % len(groups)]
                    try:
                        enroll_student(student=student, group=other, actor=actor)
                    except ValidationError:
                        pass
            students.append(student)
        return students

    def _guardians(self, tenant, center_index, students):
        for i, student in enumerate(students[: max(8, len(students) // 3)]):
            phone = f"+99873{center_index}{i + 1:06d}"
            guardian, _ = Guardian.objects.get_or_create(
                tenant=tenant,
                phone=phone,
                defaults={
                    "full_name": f"Родитель {student.full_name.split()[-1]}",
                    "email": f"parent{center_index:02d}{i + 1:02d}@demo.example.com",
                },
            )
            StudentGuardian.objects.get_or_create(
                tenant=tenant,
                student=student,
                guardian=guardian,
                defaults={
                    "relationship": "mother" if i % 2 == 0 else "father",
                    "is_primary": True,
                },
            )

    def _parent_logins(self, tenant, password):
        """Every demo parent can open the parent cabinet: login = phone, password = staff's."""
        for guardian in Guardian.objects.filter(tenant=tenant, user__isnull=True):
            try:
                provision_guardian_login(guardian, password)
            except ValidationError as exc:
                self.stdout.write(f"  Parent login skipped: {exc}")

    def _leads(self, tenant, center_index, stages, tags, groups, owner_m, actor):
        stage_cycle = ["New", "Contacted", "Trial lesson", "Lost", "New"]
        sources = [
            Lead.Source.INSTAGRAM,
            Lead.Source.TELEGRAM,
            Lead.Source.WEBSITE,
            Lead.Source.MANUAL,
            Lead.Source.OTHER,
        ]
        for i in range(8):
            stage_name = stage_cycle[i % len(stage_cycle)]
            phone = f"+99872{center_index}{i + 1:06d}"
            lead, created = Lead.objects.get_or_create(
                tenant=tenant,
                phone=phone,
                defaults={
                    "full_name": f"{FIRST_NAMES[i]} {LAST_NAMES[-(i + 1)]}",
                    "email": f"lead{center_index:02d}{i + 1:02d}@demo.example.com",
                    "source": sources[i % len(sources)],
                    "stage": stages[stage_name],
                    "assigned_to": owner_m,
                    "notes": f"Демо лид #{i + 1}",
                    "lost_reason": "relocated" if stage_name == "Lost" else "",
                    "next_follow_up_at": timezone.now() + timedelta(days=i + 1)
                    if stage_name in {"New", "Contacted", "Trial lesson"}
                    else None,
                },
            )
            if created:
                lead.tags.set(tags[: 1 + (i % 3)])
                LeadActivity.objects.create(
                    tenant=tenant,
                    lead=lead,
                    kind=LeadActivity.Kind.NOTE,
                    content=lead.notes or "Первичный контакт",
                    occurred_at=timezone.now() - timedelta(hours=i),
                    created_by=actor,
                )

        for i, group in enumerate(groups[:2]):
            phone = f"+99872{center_index}{90 + i:06d}"
            lead, _ = Lead.objects.get_or_create(
                tenant=tenant,
                phone=phone,
                defaults={
                    "full_name": f"Конверт {FIRST_NAMES[i + 5]} {LAST_NAMES[i]}",
                    "source": Lead.Source.MANUAL,
                    "stage": stages["New"],
                    "assigned_to": owner_m,
                },
            )
            if not lead.converted_student_id:
                try:
                    convert_lead(lead=lead, actor=actor, group=group)
                except ValidationError as exc:
                    self.stdout.write(f"  Lead convert skipped ({tenant.slug}): {exc}")

    def _student_logins(self, tenant, students):
        for student in students:
            if not student.phone or student.status != Student.Status.ACTIVE:
                continue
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
                self.stdout.write(f"  Student login skipped: {exc}")

    def _schedule(self, tenant, groups, rooms, teachers, actor, today):
        for group in groups:
            for weekday in group._seed_weekdays:
                rule, created = ScheduleRule.objects.get_or_create(
                    tenant=tenant,
                    group=group,
                    weekday=weekday,
                    starts_at=group._seed_starts,
                    defaults={
                        "teacher": group._seed_teacher,
                        "room": rooms[min(group._seed_room_idx, len(rooms) - 1)],
                        "ends_at": group._seed_ends,
                        "valid_from": today - timedelta(days=21),
                        "valid_until": today + timedelta(days=21),
                        "is_active": True,
                    },
                )
                if created or not Lesson.objects.filter(schedule_rule=rule).exists():
                    try:
                        generate_rule_lessons(rule=rule, actor=actor)
                    except (ValidationError, ScheduleConflict) as exc:
                        self.stdout.write(f"  Schedule skipped: {exc}")

        lessons = list(Lesson.objects.filter(tenant=tenant).order_by("starts_at"))
        topics = [
            "Введение · ДЗ: повторить конспект",
            "Практика · ДЗ: упражнения 1–10",
            "Повторение · ДЗ: тест на 15 минут",
            "Новая тема · ДЗ: выучить термины",
            "Контрольная подготовка · ДЗ: варианты A/B",
            "Разбор ошибок · ДЗ: переписать решение",
        ]
        now = timezone.now()
        for index, lesson in enumerate(lessons):
            if not lesson.topic:
                lesson.topic = f"{lesson.group.name}: {topics[index % len(topics)]}"
            if lesson.starts_at < now and lesson.status != Lesson.Status.CANCELLED:
                lesson.status = Lesson.Status.COMPLETED
            lesson.save(update_fields=["topic", "status"])
        return lessons

    def _attendance(self, lessons, actor):
        now = timezone.now()
        past = [lesson for lesson in lessons if lesson.starts_at < now][:12]
        statuses = [
            Attendance.Status.PRESENT,
            Attendance.Status.PRESENT,
            Attendance.Status.LATE,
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
                    "comment": "Опоздание"
                    if statuses[(index + offset) % len(statuses)] == Attendance.Status.LATE
                    else "",
                }
                for offset, item in enumerate(enrolled)
            ]
            try:
                save_attendance_batch(lesson=lesson, entries=entries, actor=actor)
            except ValidationError as exc:
                self.stdout.write(f"  Attendance skipped: {exc}")

    def _billing(self, tenant, students, actor, center_index):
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
        active = [s for s in students if s.status == Student.Status.ACTIVE]
        for student in active[:12]:
            if not student.subscriptions.exists():
                plan = lessons_plan if hash(str(student.id)) % 2 == 0 else monthly_plan
                create_subscription(
                    tenant=tenant,
                    student=student,
                    plan=plan,
                    starts_on=today - timedelta(days=8),
                    total_lessons=plan.lesson_limit,
                )

        methods = [Payment.Method.CASH, Payment.Method.CLICK, Payment.Method.PAYME]
        for i, student in enumerate(active[:8]):
            if Invoice.objects.filter(tenant=tenant, student=student).exists():
                continue
            amount = Decimal("800000.00") if i % 2 == 0 else Decimal("1200000.00")
            invoice = create_invoice(
                tenant=tenant,
                student=student,
                amount=amount,
                due_at=timezone.now() + timedelta(days=5 - i),
                description="Абонемент" if i % 2 else "Пакет 8 уроков",
            )
            if i % 3 == 0:
                record_payment(
                    tenant=tenant,
                    invoice=invoice,
                    amount=amount,
                    method=methods[i % len(methods)],
                    idempotency_key=f"full-seed-{center_index}-paid-{i}",
                    paid_at=timezone.now() - timedelta(days=2),
                    actor=actor,
                    note="Полная оплата",
                )
            elif i % 3 == 1:
                record_payment(
                    tenant=tenant,
                    invoice=invoice,
                    amount=amount / 2,
                    method=methods[i % len(methods)],
                    idempotency_key=f"full-seed-{center_index}-partial-{i}",
                    paid_at=timezone.now() - timedelta(days=1),
                    actor=actor,
                    note="Частичная оплата",
                )

    def _notifications(self, tenant, students):
        template, _ = NotificationTemplate.objects.get_or_create(
            tenant=tenant,
            key="lesson-reminder",
            defaults={"body": "Напоминание: урок {topic} завтра в {time}."},
        )
        NotificationTemplate.objects.get_or_create(
            tenant=tenant,
            key="payment-received",
            defaults={"body": "Оплата получена. Спасибо!"},
        )
        for student in students[:5]:
            if not student.phone:
                continue
            contact, _ = NotificationContact.objects.get_or_create(
                tenant=tenant,
                student=student,
                kind=NotificationContact.Kind.TELEGRAM,
                defaults={
                    "address": f"tg-{student.phone[-8:]}",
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
                        context={"topic": "занятие", "time": "16:00"},
                    )
                except ValidationError:
                    pass
