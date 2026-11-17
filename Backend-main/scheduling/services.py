from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from rest_framework.exceptions import APIException, ValidationError

from audit.models import record_audit

from .models import Lesson


class ScheduleConflict(APIException):
    status_code = 409
    default_code = "schedule_conflict"

    def __init__(self, conflicts):
        super().__init__({"conflicting_lessons": [str(item.id) for item in conflicts]})


def _validate_scope(tenant, group, teacher, room):
    if any(obj.tenant_id != tenant.id for obj in [group, teacher, room]):
        raise ValidationError("Group, teacher and room must belong to the active tenant.")


@transaction.atomic
def save_lesson(*, tenant, actor, request=None, instance=None, **data):
    group = data.get("group", getattr(instance, "group", None))
    teacher = data.get("teacher", getattr(instance, "teacher", None))
    room = data.get("room", getattr(instance, "room", None))
    starts_at = data.get("starts_at", getattr(instance, "starts_at", None))
    ends_at = data.get("ends_at", getattr(instance, "ends_at", None))
    _validate_scope(tenant, group, teacher, room)
    rule = data.get("schedule_rule", getattr(instance, "schedule_rule", None))
    if rule is not None and (rule.tenant_id != tenant.id or rule.group_id != group.id):
        raise ValidationError({"schedule_rule": "Schedule rule belongs to another group."})
    if starts_at >= ends_at:
        raise ValidationError({"ends_at": "End must be after start."})
    conflicts = (
        Lesson.objects.select_for_update()
        .filter(
            tenant=tenant,
            status=Lesson.Status.SCHEDULED,
            starts_at__lt=ends_at,
            ends_at__gt=starts_at,
        )
        .filter(Q(group=group) | Q(teacher=teacher) | Q(room=room))
    )
    if instance:
        conflicts = conflicts.exclude(pk=instance.pk)
    conflicts = list(conflicts[:10])
    if conflicts:
        raise ScheduleConflict(conflicts)
    if instance is None:
        lesson = Lesson.objects.create(tenant=tenant, **data)
        action = "lesson.created"
    else:
        for key, value in data.items():
            setattr(instance, key, value)
        instance.save()
        lesson = instance
        action = "lesson.updated"
    record_audit(tenant=tenant, actor=actor, action=action, instance=lesson, request=request)
    return lesson


@transaction.atomic
def generate_rule_lessons(*, rule, actor, request=None):
    """All dates or none: a conflict on one date must not leave half the term created."""
    local_tz = ZoneInfo(rule.tenant.timezone)
    current = rule.valid_from
    created = []
    while current <= rule.valid_until:
        if current.weekday() == rule.weekday:
            starts_at = timezone.make_aware(datetime.combine(current, rule.starts_at), local_tz)
            ends_at = timezone.make_aware(datetime.combine(current, rule.ends_at), local_tz)
            existing = Lesson.objects.filter(schedule_rule=rule, starts_at=starts_at).first()
            if existing:
                current += timedelta(days=1)
                continue
            lesson = save_lesson(
                tenant=rule.tenant,
                actor=actor,
                request=request,
                group=rule.group,
                teacher=rule.teacher,
                room=rule.room,
                schedule_rule=rule,
                starts_at=starts_at,
                ends_at=ends_at,
            )
            created.append(lesson)
        current += timedelta(days=1)
    return created
