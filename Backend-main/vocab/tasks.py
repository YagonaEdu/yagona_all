from celery import shared_task

from .services import send_exam_open_notifications


@shared_task
def send_vocab_exam_notifications():
    return send_exam_open_notifications()
