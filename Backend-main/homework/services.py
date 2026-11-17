from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from academics.models import Enrollment
from audit.models import record_audit
from notifications.services.learning import format_when, notify_students
from students.models import Student
from tenants.models import Membership

from .models import Homework, HomeworkAttachment, HomeworkSubmission, SubmissionFile
from .validators import MAX_SUBMISSION_FILES, validate_attachment_file, validate_submission_file

Status = HomeworkSubmission.Status
HANDED_IN = (Status.SUBMITTED, Status.LATE)


# --- access -----------------------------------------------------------------


def ensure_teacher_group(membership, group):
    if membership.role == Membership.Role.TEACHER and group.teacher_id != membership.id:
        raise PermissionDenied("Можно работать только со своими группами.")


def active_group_students(homework):
    return Student.objects.filter(
        tenant=homework.tenant,
        enrollments__group=homework.group,
        enrollments__status=Enrollment.Status.ACTIVE,
    ).distinct()


# --- submission rules -------------------------------------------------------


def deadline_passed(homework, now=None):
    return homework.due_at is not None and (now or timezone.now()) > homework.due_at


def edit_block_reason(submission, now=None):
    """None when the student may change the work, otherwise a message why not."""
    homework = submission.homework
    if submission.status == Status.GRADED:
        return "Работа уже проверена."
    if submission.status == Status.RETURNED:
        return None  # the teacher explicitly asked for a redo
    if submission.status in HANDED_IN and not homework.allow_resubmit:
        return "Пересдача для этого задания не разрешена."
    if deadline_passed(homework, now) and not homework.allow_late:
        return "Срок сдачи истёк, сдача после дедлайна не разрешена."
    return None


def can_edit(submission, now=None):
    return edit_block_reason(submission, now) is None


def can_submit(submission, now=None):
    if submission.status not in (Status.DRAFT, Status.RETURNED):
        return False
    if not can_edit(submission, now):
        return False
    return bool(submission.text.strip() or submission.link or submission.files.exists())


def _ensure_editable(submission):
    reason = edit_block_reason(submission)
    if reason:
        raise ValidationError({"detail": reason})


def _reopen(submission):
    """Editing handed-in work turns it back into a draft until re-submitted."""
    if submission.status in HANDED_IN:
        submission.status = Status.DRAFT


@transaction.atomic
def save_draft(*, homework, student, text=None, link=None):
    submission, _ = HomeworkSubmission.objects.select_for_update().get_or_create(
        tenant=homework.tenant, homework=homework, student=student
    )
    _ensure_editable(submission)
    if text is not None:
        submission.text = text
    if link is not None:
        submission.link = link
    _reopen(submission)
    submission.save()
    return submission


@transaction.atomic
def add_submission_file(*, submission, uploaded):
    submission = HomeworkSubmission.objects.select_for_update().get(pk=submission.pk)
    _ensure_editable(submission)
    if submission.files.count() >= MAX_SUBMISSION_FILES:
        raise ValidationError(
            {"file": f"Можно прикрепить не больше {MAX_SUBMISSION_FILES} файлов."}
        )
    name, size = validate_submission_file(uploaded)
    item = SubmissionFile.objects.create(
        tenant=submission.tenant,
        submission=submission,
        file=uploaded,
        original_name=name[:255],
        size=size,
        content_type=(getattr(uploaded, "content_type", "") or "")[:100],
    )
    _reopen(submission)
    submission.save()
    return item


@transaction.atomic
def remove_submission_file(*, submission, file_id):
    submission = HomeworkSubmission.objects.select_for_update().get(pk=submission.pk)
    _ensure_editable(submission)
    item = submission.files.filter(id=file_id).first()
    if item is None:
        from django.http import Http404

        raise Http404
    item.file.delete(save=False)
    item.delete()
    _reopen(submission)
    submission.save()


@transaction.atomic
def submit(*, submission, now=None):
    now = now or timezone.now()
    submission = HomeworkSubmission.objects.select_for_update().get(pk=submission.pk)
    homework = submission.homework
    if submission.status in HANDED_IN:
        raise ValidationError({"detail": "Работа уже сдана."})
    _ensure_editable(submission)
    if not (submission.text.strip() or submission.link or submission.files.exists()):
        raise ValidationError({"detail": "Добавьте текст, ссылку или файл перед сдачей."})
    submission.status = Status.LATE if deadline_passed(homework, now) else Status.SUBMITTED
    submission.submitted_at = now
    submission.attempt += 1
    submission.save()
    return submission


# --- teacher actions --------------------------------------------------------


def _ensure_reviewable(submission):
    if submission.status not in (*HANDED_IN, Status.GRADED):
        raise ValidationError({"detail": "Работа ещё не сдана."})


@transaction.atomic
def grade(*, submission, score, feedback, actor, request=None):
    _ensure_reviewable(submission)
    max_score = submission.homework.max_score
    if max_score is None:
        if score is not None:
            raise ValidationError({"score": "Задание без оценки: баллы не ставятся."})
    else:
        if score is None:
            raise ValidationError({"score": "Укажите оценку."})
        if score > max_score:
            raise ValidationError({"score": f"Оценка не может быть больше {max_score}."})
    submission.score = score
    submission.feedback = feedback or ""
    submission.status = Status.GRADED
    submission.graded_by = actor
    submission.graded_at = timezone.now()
    submission.save()
    record_audit(
        tenant=submission.tenant,
        actor=actor,
        action="homework.grade",
        instance=submission,
        changes={"score": score, "homework": str(submission.homework_id)},
        request=request,
    )
    homework = submission.homework
    result = f"Оценка: {score} из {max_score}." if score is not None else "Работа принята."
    transaction.on_commit(
        lambda: notify_students(
            tenant=submission.tenant,
            students=[submission.student],
            key="homework_graded",
            context={"title": homework.title, "result": result},
            title="ДЗ проверено",
            actor=actor,
            metadata={"route": "homework", "homework_id": str(homework.id)},
        )
    )
    return submission


@transaction.atomic
def return_for_rework(*, submission, feedback, actor, request=None):
    _ensure_reviewable(submission)
    submission.status = Status.RETURNED
    submission.feedback = feedback
    submission.score = None
    submission.graded_by = actor
    submission.graded_at = timezone.now()
    submission.save()
    record_audit(
        tenant=submission.tenant,
        actor=actor,
        action="homework.return",
        instance=submission,
        changes={"homework": str(submission.homework_id)},
        request=request,
    )
    homework = submission.homework
    transaction.on_commit(
        lambda: notify_students(
            tenant=submission.tenant,
            students=[submission.student],
            key="homework_returned",
            context={"title": homework.title, "feedback": feedback},
            title="ДЗ на доработку",
            actor=actor,
            metadata={"route": "homework", "homework_id": str(homework.id)},
        )
    )
    return submission


def add_attachment(*, homework, uploaded=None, url="", title=""):
    if not uploaded and not url:
        raise ValidationError({"detail": "Нужен файл или ссылка."})
    item = HomeworkAttachment(tenant=homework.tenant, homework=homework, title=title, url=url)
    if uploaded:
        name, size = validate_attachment_file(uploaded)
        item.file = uploaded
        item.original_name = name[:255]
        item.size = size
        item.title = title or name[:200]
    item.save()
    return item


def mark_published(*, homework, actor):
    """Run once per homework, the first time it becomes visible to students."""
    if not homework.is_published or homework.published_at:
        return
    homework.published_at = timezone.now()
    homework.save(update_fields=["published_at", "updated_at"])
    students = list(active_group_students(homework))
    context = {
        "title": homework.title,
        "group": homework.group.name,
        "due": format_when(homework.tenant, homework.due_at),
    }
    transaction.on_commit(
        lambda: notify_students(
            tenant=homework.tenant,
            students=students,
            key="homework_new",
            context=context,
            title="Новое ДЗ",
            actor=actor,
            metadata={"route": "homework", "homework_id": str(homework.id)},
        )
    )


def remind_missing(*, homework, actor):
    """Manual nudge from the teacher to students who haven't handed in work yet."""
    if not homework.is_published:
        raise ValidationError({"detail": "Сначала опубликуйте задание."})
    done = HomeworkSubmission.objects.filter(
        homework=homework, status__in=[*HANDED_IN, Status.GRADED, Status.RETURNED]
    ).values_list("student_id", flat=True)
    students = list(active_group_students(homework).exclude(id__in=done))
    if not students:
        raise ValidationError({"detail": "Все ученики уже сдали работу."})
    notify_students(
        tenant=homework.tenant,
        students=students,
        key="homework_reminder",
        context={"title": homework.title, "due": format_when(homework.tenant, homework.due_at)},
        title="Напоминание о ДЗ",
        actor=actor,
        metadata={"route": "homework", "homework_id": str(homework.id)},
    )
    return len(students)


def send_due_reminders(now=None):
    """Notify students who haven't handed in work due within 24 hours."""
    now = now or timezone.now()
    due = Homework.objects.filter(
        is_published=True,
        reminded_at__isnull=True,
        due_at__gt=now,
        due_at__lte=now + timedelta(hours=24),
    ).select_related("tenant", "group")
    sent = 0
    for homework in due:
        done = HomeworkSubmission.objects.filter(
            homework=homework, status__in=[*HANDED_IN, Status.GRADED]
        ).values_list("student_id", flat=True)
        students = list(active_group_students(homework).exclude(id__in=done))
        notify_students(
            tenant=homework.tenant,
            students=students,
            key="homework_due_tomorrow",
            context={"title": homework.title, "due": format_when(homework.tenant, homework.due_at)},
            title="Дедлайн завтра",
            metadata={"route": "homework", "homework_id": str(homework.id)},
        )
        homework.reminded_at = now
        homework.save(update_fields=["reminded_at", "updated_at"])
        sent += 1
    return sent
