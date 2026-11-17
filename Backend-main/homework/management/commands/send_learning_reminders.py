from django.core.management.base import BaseCommand

from homework.services import send_due_reminders
from vocab.services import send_exam_open_notifications


class Command(BaseCommand):
    help = (
        "Homework 'deadline tomorrow' reminders, 'vocab exam opened' notices and "
        "expiry of abandoned exam attempts. Safe to run every 10-15 minutes."
    )

    def handle(self, *args, **options):
        homework = send_due_reminders()
        exams = send_exam_open_notifications()
        self.stdout.write(
            self.style.SUCCESS(f"Homework reminders: {homework}; exams opened: {exams}")
        )
