"""Fill one demo student's cabinet with everything the mobile app shows.

    manage.py seed_student_showcase --phone +998711000011

Run after seed_full_demo (and optionally seed_second_center / seed_learning_demo).
For every centre the student studies in it adds: a second group when one has room,
invoices in every state with payments, teaching materials, parents, extra homework
in every status and a few personal notifications. Re-running it changes nothing:
every row is found by a fixed title or key first.
"""

from datetime import timedelta
from decimal import Decimal

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from academics.models import Enrollment, Group
from academics.services import enroll_student
from assignments.models import TeachingMaterial
from attendance.models import Attendance
from attendance.services import save_attendance_batch
from billing.models import Invoice, Payment
from billing.services import create_invoice, record_payment
from core.management.demo_guard import ensure_demo_seed_allowed
from homework.models import Homework, HomeworkSubmission
from notifications.models import CenterNotification
from notifications.services.send import send_center_notification
from scheduling.models import Lesson
from students.models import Guardian, Student, StudentGuardian
from tenants.models import Membership
from users.models import User, normalize_phone

MARK = "[showcase]"

# (months back from now, share paid, method) — oldest first.
INVOICES = [
    (3, Decimal("1"), Payment.Method.CASH),
    (2, Decimal("1"), Payment.Method.CLICK),
    (1, Decimal("1"), Payment.Method.PAYME),
    (0, Decimal("0.5"), Payment.Method.CARD),
]

MATERIALS = [
    ("Конспект урока: Present Perfect", TeachingMaterial.MaterialType.TEXT, "",
     "Present Perfect = have/has + V3. Используем, когда результат важен сейчас: "
     "I have finished my homework. Маркеры: already, yet, just, ever, never."),
    ("Видео: как писать эссе за 40 минут", TeachingMaterial.MaterialType.VIDEO,
     "https://www.youtube.com/@BritishCouncilLearnEnglish", ""),
    ("Словарь темы «Education» (PDF)", TeachingMaterial.MaterialType.LINK,
     "https://example.com/materials/education-vocabulary.pdf", ""),
    ("Тренажёр: упражнения на времена", TeachingMaterial.MaterialType.LINK,
     "https://learnenglish.britishcouncil.org/grammar", ""),
]

# (title, description, due in days, submission status, score, feedback)
HOMEWORK = [
    ("Эссе «My hometown»", "120–150 слов. Опишите свой город: где он, чем известен, что вам нравится.",
     1, None, None, ""),
    ("Упражнения 12–18, стр. 45", "Письменно в тетради, сфотографируйте и отправьте.", 3, None, None, ""),
    ("Сочинение «Мой выходной»", "Перепишите второй абзац: проверьте времена глаголов.",
     -2, HomeworkSubmission.Status.RETURNED, None,
     "Хорошая структура! Исправьте времена во втором абзаце и отправьте ещё раз."),
    ("Контрольная по лексике Unit 4", "Тест из 20 вопросов на слова раздела.",
     -6, HomeworkSubmission.Status.GRADED, 92, "Отличный результат, так держать!"),
    ("Аудирование: подкаст о путешествиях", "Прослушайте запись и ответьте на 8 вопросов.",
     -9, HomeworkSubmission.Status.GRADED, 78, "Хорошо. Повторите вопросы 3 и 7."),
    ("Презентация «Любимая книга»", "5 слайдов, расскажите о книге на уроке.",
     -4, HomeworkSubmission.Status.SUBMITTED, None, ""),
]

NOTIFICATIONS = [
    ("Счёт на оплату за этот месяц",
     "Сформирован счёт за обучение. Оплатить можно в кассе центра, через Click или Payme.",
     CenterNotification.Category.PAYMENT, CenterNotification.Priority.IMPORTANT),
    ("Урок в субботу переносится", "Занятие группы в субботу начнётся на час позже. Кабинет тот же.",
     CenterNotification.Category.SCHEDULE, CenterNotification.Priority.NORMAL),
    ("Пропуск урока", "Вы отсутствовали на прошлом уроке. Материалы урока уже в приложении.",
     CenterNotification.Category.ATTENDANCE, CenterNotification.Priority.NORMAL),
    ("Пробный IELTS-тест в воскресенье",
     "Приглашаем на бесплатный пробный тест в 10:00. Запишитесь у администратора.",
     CenterNotification.Category.ANNOUNCEMENT, CenterNotification.Priority.NORMAL),
]

# (relationship, label, phone pattern filled with 4 digits)
PARENTS = [
    ("mother", "Мать", "+99890700{:04d}"),
    ("father", "Отец", "+99890800{:04d}"),
]


class Command(BaseCommand):
    help = "Fill a demo student's cabinet (every centre they study in) with showcase data."

    def add_arguments(self, parser):
        parser.add_argument("--phone", required=True, help="Student phone, e.g. +998711000011")

    @transaction.atomic
    def handle(self, *args, **options):
        ensure_demo_seed_allowed()
        phone = normalize_phone(options["phone"])
        user = User.objects.filter(phone=phone).first()
        if user is None:
            raise CommandError(f"User with phone {phone} not found. Run seed_full_demo first.")
        students = list(Student.objects.filter(user=user).select_related("tenant"))
        if not students:
            raise CommandError(f"{phone} has no student card in any centre.")
        for student in students:
            self._centre(student)

    def _centre(self, student):
        tenant = student.tenant
        actor = (
            Membership.objects.filter(tenant=tenant, role=Membership.Role.OWNER, is_active=True)
            .select_related("user")
            .first()
        )
        if actor is None:
            self.stdout.write(f"{tenant.name}: no owner, skipped")
            return
        extra_group = self._second_group(student, actor)
        groups = list(
            Group.objects.filter(
                tenant=tenant,
                enrollments__student=student,
                enrollments__status=Enrollment.Status.ACTIVE,
            ).distinct()
        )
        invoices = self._billing(student, actor)
        materials = sum(self._materials(group, actor) for group in groups)
        homework = sum(self._homework(student, group, actor) for group in groups)
        marks = sum(self._attendance(student, group, actor) for group in groups)
        parents = self._parents(student)
        sent = self._notifications(student, actor)
        joined = f" (+{extra_group})" if extra_group else ""
        self.stdout.write(
            self.style.SUCCESS(
                f"{tenant.name}: groups {len(groups)}{joined}, invoices +{invoices}, "
                f"materials +{materials}, homework +{homework}, attendance +{marks}, parents +{parents}, "
                f"notifications +{sent}"
            )
        )

    def _second_group(self, student, actor):
        if Enrollment.objects.filter(student=student, status=Enrollment.Status.ACTIVE).count() >= 2:
            return ""
        taken = Enrollment.objects.filter(student=student).values_list("group_id", flat=True)
        candidates = Group.objects.filter(tenant=student.tenant, status=Group.Status.ACTIVE).exclude(
            id__in=taken
        )
        for group in candidates:
            try:
                enroll_student(student=student, group=group, actor=actor.user)
            except ValidationError:
                continue  # full group or schedule clash: try the next one
            return group.name
        return ""

    def _billing(self, student, actor):
        tenant = student.tenant
        if Invoice.objects.filter(student=student, description__startswith=MARK).exists():
            return 0
        price = (
            Group.objects.filter(enrollments__student=student)
            .values_list("course__price", flat=True)
            .first()
        ) or Decimal("450000")
        now = timezone.now()
        for months_back, share, method in INVOICES:
            due = now - timedelta(days=30 * months_back) + timedelta(days=5)
            label = f"{months_back} мес. назад" if months_back else "этот месяц"
            invoice = create_invoice(
                tenant=tenant,
                student=student,
                amount=price,
                due_at=due,
                description=f"{MARK} Обучение · {label}",
            )
            paid = (price * share).quantize(Decimal("1"))
            if paid:
                record_payment(
                    tenant=tenant,
                    invoice=invoice,
                    amount=paid,
                    method=method,
                    idempotency_key=f"showcase-{student.id}-{months_back}",
                    paid_at=due - timedelta(days=3),
                    actor=actor.user,
                    note="Демо-оплата",
                )
        # One overdue invoice (extra materials) and one for next month.
        create_invoice(
            tenant=tenant,
            student=student,
            amount=Decimal("120000"),
            due_at=now - timedelta(days=4),
            description=f"{MARK} Учебные материалы",
        )
        create_invoice(
            tenant=tenant,
            student=student,
            amount=price,
            due_at=now + timedelta(days=28),
            description=f"{MARK} Обучение · следующий месяц",
        )
        return len(INVOICES) + 2

    def _materials(self, group, actor):
        teacher = group.teacher or actor
        created = 0
        for title, kind, link, text in MATERIALS:
            _, made = TeachingMaterial.objects.get_or_create(
                tenant=group.tenant,
                group=group,
                title=title,
                defaults={
                    "teacher": teacher,
                    "course": group.course,
                    "material_type": kind,
                    "link": link,
                    "text_content": text,
                    "topic": group.course.name if group.course_id else "",
                    "status": TeachingMaterial.Status.PUBLISHED,
                    "is_published": True,
                },
            )
            created += made
        return created

    def _homework(self, student, group, actor):
        now = timezone.now()
        created = 0
        for title, description, due_days, status, score, feedback in HOMEWORK:
            homework, made = Homework.objects.get_or_create(
                tenant=group.tenant,
                group=group,
                title=title,
                defaults={
                    "description": description,
                    "due_at": now + timedelta(days=due_days),
                    "max_score": 100,
                    "allow_late": True,
                    "allow_resubmit": True,
                    "is_published": True,
                    "published_at": now + timedelta(days=due_days - 5),
                    "created_by": actor.user,
                },
            )
            created += made
            if status is None:
                continue
            submitted_at = homework.due_at - timedelta(hours=6)
            graded = status in {HomeworkSubmission.Status.GRADED, HomeworkSubmission.Status.RETURNED}
            HomeworkSubmission.objects.get_or_create(
                tenant=group.tenant,
                homework=homework,
                student=student,
                defaults={
                    "status": status,
                    "text": "Работа выполнена, фото в приложении.",
                    "submitted_at": submitted_at,
                    "score": score,
                    "feedback": feedback,
                    "graded_by": actor.user if graded else None,
                    "graded_at": submitted_at + timedelta(days=1) if graded else None,
                    "attempt": 1,
                },
            )
        return created

    def _attendance(self, student, group, actor):
        # Marks the student's past lessons that have no mark yet: mostly present,
        # an occasional late and one absence, like a real month.
        cycle = [Attendance.Status.PRESENT] * 5 + [Attendance.Status.LATE, Attendance.Status.PRESENT, Attendance.Status.ABSENT]
        lessons = (
            Lesson.objects.filter(tenant=group.tenant, group=group, starts_at__lt=timezone.now())
            .exclude(status=Lesson.Status.CANCELLED)
            .exclude(attendance__student=student)
            .order_by("starts_at")
        )
        marked = 0
        for index, lesson in enumerate(lessons):
            status = cycle[index % len(cycle)]
            save_attendance_batch(
                lesson=lesson,
                entries=[{"student": student, "status": status, "comment": "Не пришёл" if status == Attendance.Status.ABSENT else ""}],
                actor=actor.user,
            )
            marked += 1
        return marked

    def _parents(self, student):
        tenant = student.tenant
        created = 0
        surname = student.full_name.split()[-1] if student.full_name else ""
        seed = int(str(student.id.int)[-4:])
        for index, (relationship, label, phone_pattern) in enumerate(PARENTS):
            phone = normalize_phone(phone_pattern.format((seed + index) % 10000))
            guardian, _ = Guardian.objects.get_or_create(
                tenant=tenant,
                phone=phone,
                defaults={"full_name": f"{label} — {surname}".strip(" —")},
            )
            _, made = StudentGuardian.objects.get_or_create(
                tenant=tenant,
                student=student,
                guardian=guardian,
                defaults={"relationship": relationship, "is_primary": index == 0},
            )
            created += made
        return created

    def _notifications(self, student, actor):
        tenant = student.tenant
        sent = 0
        for title, message, category, priority in NOTIFICATIONS:
            if CenterNotification.objects.filter(tenant=tenant, title=title).exists():
                continue
            send_center_notification(
                tenant=tenant,
                created_by=actor.user,
                title=title,
                message=message,
                category=category,
                priority=priority,
                recipient_type=CenterNotification.RecipientType.STUDENT,
                send_push=False,
                student_ids=[student.id],
                metadata={"route": category},
            )
            sent += 1
        return sent
