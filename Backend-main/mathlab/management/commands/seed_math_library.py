"""
Loads the General Mathematics library (sections, topics, starter lessons).

Safe to run again: everything is matched by slug, exercises by (lesson, purpose,
order), so their ids — and the students' attempts on them — survive an update.
Every exercise is checked before anything is written: its answer must be well
formed and the checker must accept its own expected answer.

    python manage.py seed_math_library
    python manage.py seed_math_library --enable-tenant inha   # also turn it on for a centre
"""

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from mathlab import checking
from mathlab.content import CATEGORIES
from mathlab.content_algebra import ALGEBRA
from mathlab.content_lessons import FUNDAMENTALS
from mathlab.models import (
    LessonBlock,
    MathAccess,
    MathCategory,
    MathExercise,
    MathLesson,
    MathTopic,
)

LESSONS = [*FUNDAMENTALS, *ALGEBRA]


def validate_library():
    errors = []
    topic_slugs = {slug for category in CATEGORIES for slug, _ in category["topics"]}
    for lesson in LESSONS:
        if lesson["topic"] not in topic_slugs:
            errors.append(f"{lesson['slug']}: unknown topic {lesson['topic']}")
        for purpose in ("practice", "quiz"):
            for index, item in enumerate(lesson.get(purpose, []), start=1):
                where = f"{lesson['slug']} {purpose} #{index}"
                error = checking.validate_answer(item["kind"], item["answer"], item.get("options"))
                if error:
                    errors.append(f"{where}: {error}")
                    continue
                if item["kind"] == "choice":
                    given = item["answer"]["option"]
                else:
                    given = checking.expected_text(item["kind"], item["answer"])
                verdict = checking.check(item["kind"], item["answer"], given, item.get("options", []))
                if verdict != checking.Verdict.CORRECT:
                    errors.append(f"{where}: its own answer {given!r} is not accepted ({verdict})")
    return errors


class Command(BaseCommand):
    help = "Create or update the General Mathematics library."

    def add_arguments(self, parser):
        parser.add_argument(
            "--enable-tenant",
            dest="tenant_slug",
            help="Also turn the module on for the whole centre with this slug.",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        errors = validate_library()
        if errors:
            raise CommandError("Library has errors:\n" + "\n".join(errors))

        topics = {}
        for c_order, data in enumerate(CATEGORIES, start=1):
            category, _ = MathCategory.objects.update_or_create(
                slug=data["slug"],
                defaults={
                    "title": data["title"],
                    "description": data["description"],
                    "icon": data["icon"],
                    "order": c_order,
                    "is_published": True,
                },
            )
            for t_order, (slug, title) in enumerate(data["topics"], start=1):
                topics[slug], _ = MathTopic.objects.update_or_create(
                    slug=slug,
                    defaults={
                        "category": category,
                        "title": title,
                        "order": t_order,
                        "is_published": True,
                    },
                )

        orders = {}
        for data in LESSONS:
            orders[data["topic"]] = orders.get(data["topic"], 0) + 1
            lesson, _ = MathLesson.objects.update_or_create(
                slug=data["slug"],
                defaults={
                    "topic": topics[data["topic"]],
                    "title": data["title"],
                    "summary": data["summary"],
                    "minutes": data["minutes"],
                    "order": orders[data["topic"]],
                    "is_published": True,
                },
            )
            lesson.blocks.all().delete()
            LessonBlock.objects.bulk_create(
                LessonBlock(
                    lesson=lesson,
                    kind=block["kind"],
                    order=index,
                    title=block.get("title", {}),
                    body=block.get("body", {}),
                    steps=block.get("steps", []),
                )
                for index, block in enumerate(data["blocks"], start=1)
            )
            for purpose in (MathExercise.Purpose.PRACTICE, MathExercise.Purpose.QUIZ):
                items = data.get(purpose, [])
                for index, item in enumerate(items, start=1):
                    MathExercise.objects.update_or_create(
                        lesson=lesson,
                        purpose=purpose,
                        order=index,
                        defaults={
                            "kind": item["kind"],
                            "prompt": item["prompt"],
                            "options": item.get("options", []),
                            "answer": item["answer"],
                            "hint": item.get("hint", {}),
                            "explanation": item.get("explanation", {}),
                        },
                    )
                # Exercises removed from the content: dropped unless students already answered them.
                extra = lesson.exercises.filter(purpose=purpose, order__gt=len(items))
                extra.filter(attempts__isnull=True).delete()

        self.stdout.write(
            self.style.SUCCESS(
                f"Maths library: {MathCategory.objects.count()} sections, "
                f"{MathTopic.objects.count()} topics, {MathLesson.objects.count()} lessons, "
                f"{MathExercise.objects.count()} exercises."
            )
        )

        slug = options.get("tenant_slug")
        if slug:
            from tenants.models import Tenant

            tenant = Tenant.objects.filter(slug__iexact=slug).first()
            if tenant is None:
                raise CommandError(f"Centre {slug!r} not found.")
            _, created = MathAccess.objects.get_or_create(tenant=tenant, course=None, group=None)
            state = "turned on" if created else "already on"
            self.stdout.write(self.style.SUCCESS(f"Maths {state} for {tenant.name}."))
