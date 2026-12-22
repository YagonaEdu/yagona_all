from django.db import transaction
from rest_framework.exceptions import ValidationError

from audit.models import record_audit
from students.models import Student
from students.services import (
    find_student_login_user,
    provision_student_login,
    temporary_student_password,
)
from tenants.models import NON_STAFF_ROLES, Membership
from users.models import normalize_phone

from .models import Lead, LeadActivity, LeadStage


@transaction.atomic
def convert_lead(*, lead, actor, request=None, group=None):
    lead = Lead.objects.select_for_update().get(pk=lead.pk, tenant=lead.tenant)
    if lead.converted_student_id:
        raise ValidationError({"lead": "Lead has already been converted."})

    phone = normalize_phone(lead.phone) or ""
    email = (lead.email or "").strip().lower()

    if phone:
        duplicate = Student.objects.filter(tenant=lead.tenant, phone=phone).first()
        if duplicate:
            raise ValidationError(
                {
                    "phone": (
                        f"Ученик с этим телефоном уже есть: «{duplicate.full_name}». "
                        "Конвертация не нужна — откройте карточку ученика."
                    )
                }
            )

    login_user = find_student_login_user(phone=phone or None, email=email or None)
    if login_user is not None:
        linked = Student.objects.filter(tenant=lead.tenant, user=login_user).first()
        if linked:
            raise ValidationError(
                {
                    "phone": (
                        f"Этот контакт уже привязан к ученику «{linked.full_name}». "
                        "Измените телефон/email у лида или работайте с существующим учеником."
                    )
                }
            )
        if (
            Membership.objects.filter(user=login_user)
            .exclude(role__in=NON_STAFF_ROLES)
            .exists()
        ):
            raise ValidationError({"phone": "Этот телефон или email уже используется сотрудником."})

    student = Student.objects.create(
        tenant=lead.tenant,
        full_name=lead.full_name,
        phone=phone or None,
        email=email,
        notes=lead.notes,
    )
    if student.phone:
        password = temporary_student_password(student)
        user = provision_student_login(student, password)
        if user.temporary_password_set:
            student.temporary_password = password
    if group is not None:
        from academics.services import enroll_student

        enroll_student(student=student, group=group, actor=actor, request=request)
    won_stage = LeadStage.objects.filter(tenant=lead.tenant, is_won=True).first()
    if won_stage:
        lead.stage = won_stage
    lead.converted_student = student
    lead.save(update_fields=["stage", "converted_student", "updated_at"])
    LeadActivity.objects.create(
        tenant=lead.tenant,
        lead=lead,
        kind=LeadActivity.Kind.STAGE_CHANGE,
        content="Lead converted to student.",
        occurred_at=lead.updated_at,
        created_by=actor,
    )
    record_audit(
        tenant=lead.tenant,
        actor=actor,
        action="lead.converted",
        instance=lead,
        changes={"student_id": str(student.id)},
        request=request,
    )
    return student
