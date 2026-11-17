"""Temporary homework / vocabulary demo data for real accounts.

    manage.py seed_learning_demo --teacher teacher1@algoritm.example.com
    manage.py seed_learning_demo --student +998950013716
    manage.py seed_learning_demo --teacher ... --clear     # remove exactly what was seeded

Every row gets a deterministic UUID (uuid5 of group + key), so re-running updates the
same rows and --clear deletes only them. Rows are written directly — no notifications.
"""

import uuid
from datetime import timedelta

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from academics.models import Enrollment, Group
from core.management.demo_guard import ensure_demo_seed_allowed
from homework.models import Homework, HomeworkSubmission
from students.models import Student
from tenants.models import Membership
from users.models import User, normalize_phone
from vocab.models import VocabAttempt, VocabExam, VocabList, VocabProgress, VocabWord

from .seed_demo import MATH_WORDS

NAMESPACE = uuid.UUID("5b0c3f1e-7d2a-4e8b-9a61-2f4c8d9e1a77")

PYTHON_WORDS = [
    ("variable", "переменная", "/ˈveəriəbl/", "Store the result in a variable."),
    ("function", "функция", "/ˈfʌŋkʃn/", "This function returns a list."),
    ("loop", "цикл", "/luːp/", "Use a for loop to repeat it."),
    ("list", "список", "/lɪst/", "Add the item to the list."),
    ("dictionary", "словарь", "/ˈdɪkʃənri/", "A dictionary maps keys to values."),
    ("string", "строка", "/strɪŋ/", "Names are stored as strings."),
    ("integer", "целое число", "/ˈɪntɪdʒə/", "Age is an integer."),
    ("condition", "условие", "/kənˈdɪʃn/", "The condition is true."),
    ("class", "класс", "/klɑːs/", "Create a class for the user."),
    ("object", "объект", "/ˈɒbdʒɪkt/", "Every value is an object."),
    ("method", "метод", "/ˈmeθəd/", "Call the method on the object."),
    ("module", "модуль", "/ˈmɒdjuːl/", "Import the math module."),
    ("exception", "исключение", "/ɪkˈsepʃn/", "Catch the exception."),
    ("argument", "аргумент", "/ˈɑːɡjumənt/", "Pass two arguments."),
    ("index", "индекс", "/ˈɪndeks/", "Lists start at index zero."),
    ("syntax", "синтаксис", "/ˈsɪntæks/", "Check the syntax."),
    ("bug", "ошибка|баг", "/bʌɡ/", "We found a bug."),
    ("debug", "отлаживать", "/ˌdiːˈbʌɡ/", "Debug the program step by step."),
    ("library", "библиотека", "/ˈlaɪbrəri/", "Install the library with pip."),
    ("output", "вывод", "/ˈaʊtpʊt/", "Print the output."),
]

WEB_WORDS = [
    ("request", "запрос", "/rɪˈkwest/", "The browser sends a request."),
    ("response", "ответ", "/rɪˈspɒns/", "The server returns a response."),
    ("server", "сервер", "/ˈsɜːvə/", "Deploy the app to the server."),
    ("browser", "браузер", "/ˈbraʊzə/", "Open the page in the browser."),
    ("layout", "макет|вёрстка", "/ˈleɪaʊt/", "The layout uses a grid."),
    ("stylesheet", "таблица стилей", "/ˈstaɪlʃiːt/", "Link the stylesheet."),
    ("element", "элемент", "/ˈelɪmənt/", "Select the element by id."),
    ("attribute", "атрибут", "/ˈætrɪbjuːt/", "Add an alt attribute."),
    ("component", "компонент", "/kəmˈpəʊnənt/", "Split the page into components."),
    ("deploy", "развернуть|задеплоить", "/dɪˈplɔɪ/", "Deploy on Friday? Never."),
    ("database", "база данных", "/ˈdeɪtəbeɪs/", "Save the user in the database."),
    ("query", "запрос к базе", "/ˈkwɪəri/", "The query is too slow."),
    ("endpoint", "эндпоинт|точка доступа", "/ˈendpɔɪnt/", "Call the login endpoint."),
    ("framework", "фреймворк", "/ˈfreɪmwɜːk/", "React is a popular framework."),
    ("responsive", "адаптивный", "/rɪˈspɒnsɪv/", "Make the site responsive."),
    ("header", "шапка|заголовок", "/ˈhedə/", "Put the logo in the header."),
    ("form", "форма", "/fɔːm/", "Validate the form."),
    ("link", "ссылка", "/lɪŋk/", "Click the link."),
    ("cache", "кэш", "/kæʃ/", "Clear the cache."),
    ("cookie", "куки", "/ˈkʊki/", "The cookie stores the session."),
]

GENERAL_WORDS = [
    ("homework", "домашнее задание", "/ˈhəʊmwɜːk/", "Do your homework."),
    ("lesson", "урок", "/ˈlesn/", "The lesson starts at nine."),
    ("teacher", "учитель", "/ˈtiːtʃə/", "Ask the teacher."),
    ("question", "вопрос", "/ˈkwestʃən/", "I have a question."),
    ("answer", "ответ", "/ˈɑːnsə/", "Write the answer."),
    ("mistake", "ошибка", "/mɪˈsteɪk/", "Everyone makes mistakes."),
    ("example", "пример", "/ɪɡˈzɑːmpl/", "Give an example."),
    ("exercise", "упражнение", "/ˈeksəsaɪz/", "Do exercise five."),
    ("deadline", "срок сдачи|дедлайн", "/ˈdedlaɪn/", "The deadline is Friday."),
    ("grade", "оценка", "/ɡreɪd/", "She got a good grade."),
    ("practice", "практика", "/ˈpræktɪs/", "Practice every day."),
    ("explain", "объяснять", "/ɪkˈspleɪn/", "Explain your answer."),
]


def pick_words(group):
    name = f"{group.course.name} {group.name}".lower()
    if "python" in name:
        return "Python: базовые термины", "A2", PYTHON_WORDS
    if "web" in name or "веб" in name:
        return "Web: термины разработчика", "A2", WEB_WORDS
    if "мат" in name or "math" in name:
        return "Math in English", "A2", MATH_WORDS
    return "Учебная лексика", "A1", GENERAL_WORDS


def demo_id(group, key):
    return uuid.uuid5(NAMESPACE, f"{group.id}:{key}")


class Command(BaseCommand):
    help = (
        "Seed (or --clear) temporary homework and vocabulary for a teacher's or student's groups."
    )

    def add_arguments(self, parser):
        parser.add_argument("--teacher", help="Teacher email: seeds every group they teach.")
        parser.add_argument("--student", help="Student phone: seeds every group they study in.")
        parser.add_argument("--clear", action="store_true", help="Remove the seeded rows instead.")

    @transaction.atomic
    def handle(self, *args, **options):
        ensure_demo_seed_allowed()
        targets = []  # (group, focus_student or None)
        if options["teacher"]:
            user = User.objects.filter(email__iexact=options["teacher"].strip()).first()
            if user is None:
                raise CommandError(f"Teacher {options['teacher']} not found.")
            memberships = Membership.objects.filter(
                user=user, role=Membership.Role.TEACHER, is_active=True
            )
            for group in Group.objects.filter(teacher__in=memberships).select_related(
                "course", "tenant", "teacher__user"
            ):
                targets.append((group, None))
        if options["student"]:
            phone = normalize_phone(options["student"])
            students = list(Student.objects.filter(phone=phone).select_related("tenant"))
            if not students:
                raise CommandError(f"Student {options['student']} not found.")
            for student in students:
                for enrollment in Enrollment.objects.filter(
                    student=student, status=Enrollment.Status.ACTIVE
                ).select_related("group__course", "group__tenant", "group__teacher__user"):
                    targets.append((enrollment.group, student))
        if not targets:
            raise CommandError("Pass --teacher and/or --student (with at least one active group).")

        for group, focus in targets:
            label = f"{group.tenant.name} · {group.name}"
            if options["clear"]:
                self.stdout.write(f"{label}: removed {self._clear(group)}")
            else:
                self._clear(group)
                self.stdout.write(f"{label}: {self._seed(group, focus)}")

    # --- clear -----------------------------------------------------------------

    def _clear(self, group):
        exam_ids = [demo_id(group, "exam")]
        list_ids = [demo_id(group, "list")]
        homework_ids = [demo_id(group, f"hw:{key}") for key in ("graded", "active", "overdue")]
        removed = VocabAttempt.objects.filter(exam_id__in=exam_ids).delete()[0]
        removed += VocabExam.objects.filter(id__in=exam_ids).delete()[0]
        removed += VocabList.objects.filter(id__in=list_ids).delete()[0]
        removed += Homework.objects.filter(id__in=homework_ids).delete()[0]
        return f"{removed} rows"

    # --- seed ------------------------------------------------------------------

    def _seed(self, group, focus):
        now = timezone.now()
        tenant = group.tenant
        author = group.teacher.user if group.teacher_id else None
        students = list(
            Student.objects.filter(
                enrollments__group=group, enrollments__status=Enrollment.Status.ACTIVE
            )
            .distinct()
            .order_by("full_name")
        )
        # The focus student goes first so their own rows follow the script below.
        if focus is not None:
            students = [focus] + [s for s in students if s.id != focus.id]

        list_title, level, words = pick_words(group)
        hw_specs = {
            "graded": {
                "title": f"{list_title}: повторение темы",
                "description": "Выполните упражнения 1–5 и пришлите ответы текстом или фото.",
                "due_at": now - timedelta(days=4),
                "max_score": 10,
                "allow_resubmit": False,
            },
            "active": {
                "title": "Мини-проект недели",
                "description": (
                    "Сделайте небольшой проект по теме урока. Сдайте ссылку на работу или "
                    "файл, можно добавить голосовое объяснение (до 2 минут)."
                ),
                "due_at": now + timedelta(days=2, hours=3),
                "max_score": 10,
                "allow_resubmit": True,
            },
            "overdue": {
                "title": "Тест по пройденному материалу",
                "description": "Ответьте письменно на вопросы из презентации урока.",
                "due_at": now - timedelta(days=1, hours=2),
                "max_score": 5,
                "allow_resubmit": False,
            },
        }
        homeworks = {}
        for key, spec in hw_specs.items():
            homeworks[key], _ = Homework.objects.update_or_create(
                id=demo_id(group, f"hw:{key}"),
                defaults={
                    **spec,
                    "tenant": tenant,
                    "group": group,
                    "allow_late": True,
                    "is_published": True,
                    "published_at": now - timedelta(days=6),
                    "reminded_at": now,
                    "created_by": author,
                },
            )

        submissions = 0
        for index, student in enumerate(students):
            mine = focus is not None and student.id == focus.id
            plan = self._submission_plan(index, mine)
            for key, (status_, score) in plan.items():
                if status_ is None:
                    continue
                homework = homeworks[key]
                late = status_ == "late" or (key == "overdue" and status_ != "draft")
                submitted_at = (
                    homework.due_at + timedelta(hours=5)
                    if late
                    else homework.due_at - timedelta(days=1, hours=index)
                )
                graded = status_ in ("graded", "returned")
                HomeworkSubmission.objects.create(
                    tenant=tenant,
                    homework=homework,
                    student=student,
                    status=status_,
                    text=f"Ответ ученика {student.full_name.split()[0]}: всё сделал по шагам.",
                    submitted_at=None if status_ == "draft" else submitted_at,
                    attempt=0 if status_ == "draft" else 1,
                    score=score if status_ == "graded" else None,
                    feedback=(
                        "Хорошо! Обратите внимание на оформление ответа."
                        if status_ == "graded"
                        else "Добавьте вывод и пример."
                        if status_ == "returned"
                        else ""
                    ),
                    graded_by=author if graded else None,
                    graded_at=now - timedelta(hours=3) if graded else None,
                )
                submissions += 1

        vocab_list, _ = VocabList.objects.update_or_create(
            id=demo_id(group, "list"),
            defaults={
                "tenant": tenant,
                "group": group,
                "course": group.course,
                "title": list_title,
                "level": level,
                "description": "Слова к текущему модулю курса.",
                "is_published": True,
                "created_by": author,
            },
        )
        word_rows = []
        for order, (term, translation, transcription, example) in enumerate(words, start=1):
            word, _ = VocabWord.objects.update_or_create(
                id=demo_id(group, f"word:{term}"),
                defaults={
                    "tenant": tenant,
                    "list": vocab_list,
                    "term": term,
                    "translation": translation,
                    "transcription": transcription,
                    "example": example,
                    "order": order,
                },
            )
            word_rows.append(word)

        exam, _ = VocabExam.objects.update_or_create(
            id=demo_id(group, "exam"),
            defaults={
                "tenant": tenant,
                "list": vocab_list,
                "group": group,
                "title": f"{list_title} · экзамен",
                "mode": VocabExam.Mode.MIXED,
                "direction": VocabExam.Direction.BOTH,
                "questions_count": min(15, len(word_rows)),
                "time_limit_sec": 600,
                "opens_at": now - timedelta(hours=2),
                "closes_at": now + timedelta(days=10),
                "attempts_allowed": 3,
                "pass_score": 70,
                "shuffle": True,
                "is_published": True,
                "opened_notified_at": now,
                "created_by": author,
            },
        )

        # Classmates already have results; the focus student is left to take the exam.
        attempts = 0
        total = exam.questions_count
        for index, student in enumerate(students):
            if focus is not None and student.id == focus.id:
                continue
            if index % 4 == 3:
                continue  # "not started" rows in the teacher's table
            correct = max(0, total - (index % 5) * 2)
            started = now - timedelta(hours=5 + index)
            VocabAttempt.objects.create(
                tenant=tenant,
                exam=exam,
                student=student,
                started_at=started,
                deadline_at=started + timedelta(seconds=exam.time_limit_sec),
                finished_at=started + timedelta(minutes=6),
                status=VocabAttempt.Status.FINISHED,
                score_percent=round(correct * 100 / total) if total else 0,
                correct_count=correct,
                total=total,
            )
            attempts += 1

        progress = 0
        if focus is not None:
            # A few words already learned, a handful due for review today.
            for index, word in enumerate(word_rows[:12]):
                learned = index < 4
                VocabProgress.objects.update_or_create(
                    student=focus,
                    word=word,
                    defaults={
                        "tenant": tenant,
                        "box": 5 if learned else 2,
                        "correct_streak": 4 if learned else 1,
                        "next_review_at": now + timedelta(days=12)
                        if learned
                        else now - timedelta(hours=1),
                        "last_reviewed_at": now - timedelta(days=2),
                    },
                )
                progress += 1

        return (
            f"3 homeworks, {submissions} submissions, list «{list_title}» "
            f"({len(word_rows)} words), exam with {attempts} finished attempts"
            + (f", {progress} practice cards for {focus.full_name}" if focus else "")
        )

    @staticmethod
    def _submission_plan(index, mine):
        """(status, score) per homework key; None = not handed in."""
        if mine:
            return {
                "graded": ("graded", 9),
                "active": ("draft", None),
                "overdue": (None, None),
            }
        variants = [
            {"graded": ("graded", 10), "active": ("submitted", None), "overdue": ("late", None)},
            {"graded": ("graded", 7), "active": (None, None), "overdue": ("graded", 4)},
            {"graded": ("returned", None), "active": ("submitted", None), "overdue": (None, None)},
            {"graded": ("late", None), "active": (None, None), "overdue": ("late", None)},
            {"graded": (None, None), "active": ("submitted", None), "overdue": (None, None)},
        ]
        return variants[index % len(variants)]
