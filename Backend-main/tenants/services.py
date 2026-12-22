from datetime import date, timedelta

from django.db import transaction
from django.utils.text import slugify
from rest_framework.exceptions import ValidationError

from crm.models import LeadStage
from homework.validators import MB, validate_upload
from tenants.models import Membership, PlatformPlan, Tenant, TenantDocument
from users.models import User, normalize_phone

# Contracts, licences, passports: documents and scans only (never html/svg served inline).
DOCUMENT_EXTENSIONS = {".pdf", ".doc", ".docx", ".jpg", ".jpeg", ".png"}
MAX_DOCUMENT_SIZE = 20 * MB


def resolve_plan(plan_code):
    code = (plan_code or Tenant.Plan.BUSINESS).strip().lower() or Tenant.Plan.BUSINESS
    catalog = PlatformPlan.objects.filter(code=code).first()
    if catalog is None and not PlatformPlan.objects.exists():
        return code, None
    if catalog is None:
        raise ValidationError(
            {"plan": f"Тариф «{code}» не найден. Создайте его в каталоге тарифов."}
        )
    if not catalog.is_active:
        raise ValidationError({"plan": f"Тариф «{catalog.name}» отключён."})
    return catalog.code, catalog


def licensed_until_for_plan(plan_obj, plan_code, billing_cycle, start):
    if plan_obj and plan_obj.duration_days:
        return start + timedelta(days=plan_obj.duration_days)
    if (plan_obj and plan_obj.is_trial) or plan_code == Tenant.Plan.TRIAL:
        return start + timedelta(days=14)
    if billing_cycle == Tenant.BillingCycle.MONTHLY:
        return start + timedelta(days=30)
    return start + timedelta(days=365)


DEFAULT_STAGES = [
    ("New", 10, False, False),
    ("Contacted", 20, False, False),
    ("Trial lesson", 30, False, False),
    ("Won", 40, True, False),
    ("Lost", 50, False, True),
]


def ensure_default_stages(tenant):
    for name, position, is_won, is_lost in DEFAULT_STAGES:
        LeadStage.objects.update_or_create(
            tenant=tenant,
            position=position,
            defaults={"name": name, "is_won": is_won, "is_lost": is_lost},
        )


def unique_slug(name, slug=None):
    base = slugify(slug or name, allow_unicode=True).lower() or "center"
    candidate = base
    index = 2
    while Tenant.objects.filter(slug=candidate).exists():
        candidate = f"{base}-{index}"
        index += 1
    return candidate


def _claim_owner_account(user, tenant, password):
    """An existing account becomes the owner. Its password (and a disabled flag) is reset only
    when nobody else uses it: a typo in the owner's contact must not take over a stranger."""
    from students.services import account_is_private_to

    if user.is_superuser or user.is_staff:
        raise ValidationError({"owner_email": "Этот контакт нельзя сделать владельцем центра."})
    if account_is_private_to(user, tenant):
        if password:
            user.set_password(password)
            user.must_change_password = True
        user.is_active = True


@transaction.atomic
def provision_center(
    *,
    name,
    slug=None,
    owner_email=None,
    owner_phone=None,
    owner_password,
    owner_first_name="",
    owner_last_name="",
    plan=Tenant.Plan.BUSINESS,
    billing_cycle=Tenant.BillingCycle.YEARLY,
    monthly_price=0,
    licensed_from=None,
    licensed_until=None,
    includes_crm=True,
    includes_app=True,
    legal_name="",
    legal_address="",
    city="",
    contact_phone="",
    stir="",
    director_name="",
    contract_number="",
    contract_signed_on=None,
    notes="",
    documents=None,
):
    name = (name or "").strip()
    if not name:
        raise ValidationError({"name": "Укажите название учебного центра."})
    owner_email = (owner_email or "").strip().lower() or None
    owner_phone = normalize_phone(owner_phone)
    if not owner_email and not owner_phone:
        raise ValidationError("Нужен email или телефон владельца центра.")
    if not owner_password:
        raise ValidationError({"owner_password": "Задайте пароль владельцу центра."})
    if not includes_crm and not includes_app:
        raise ValidationError("Подключите CRM, приложение или оба продукта.")

    plan_code, plan_obj = resolve_plan(plan)
    if plan_obj is not None:
        if monthly_price in (None, "", 0) and plan_obj.default_monthly_price is not None:
            monthly_price = plan_obj.default_monthly_price
        if not billing_cycle:
            billing_cycle = plan_obj.default_billing_cycle
        if includes_crm is True and includes_app is True:
            # keep explicit True defaults, but if caller used defaults we already have them
            pass
        # Prefer catalog product defaults only when both still default-true from missing data —
        # provision already receives explicit booleans from serializer.

    start = licensed_from or date.today()
    if licensed_until is None:
        licensed_until = licensed_until_for_plan(
            plan_obj, plan_code, billing_cycle or Tenant.BillingCycle.YEARLY, start
        )

    tenant = Tenant.objects.create(
        name=name,
        slug=unique_slug(name, slug),
        plan=plan_code,
        billing_cycle=billing_cycle or Tenant.BillingCycle.YEARLY,
        monthly_price=monthly_price or 0,
        licensed_from=start,
        licensed_until=licensed_until,
        includes_crm=includes_crm,
        includes_app=includes_app,
        legal_name=(legal_name or "").strip(),
        legal_address=(legal_address or "").strip(),
        city=(city or "").strip(),
        contact_phone=(contact_phone or "").strip() or (owner_phone or ""),
        stir=(stir or "").strip(),
        director_name=(director_name or "").strip()
        or f"{owner_first_name or ''} {owner_last_name or ''}".strip(),
        contract_number=(contract_number or "").strip(),
        contract_signed_on=contract_signed_on,
        notes=(notes or "").strip(),
    )
    ensure_default_stages(tenant)

    user = None
    if owner_email:
        user = User.objects.filter(email=owner_email).first()
    if user is None and owner_phone:
        user = User.objects.filter(phone=owner_phone).first()
    if user is None:
        user = User.objects.create_user(
            email=owner_email,
            phone=owner_phone,
            password=owner_password,
            first_name=owner_first_name or "",
            last_name=owner_last_name or "",
            must_change_password=True,
        )
    else:
        _claim_owner_account(user, tenant, owner_password)
        if owner_first_name:
            user.first_name = owner_first_name
        if owner_last_name:
            user.last_name = owner_last_name
        if owner_email and not user.email:
            user.email = owner_email
        if owner_phone and not user.phone:
            user.phone = owner_phone
        user.save()

    Membership.objects.update_or_create(
        tenant=tenant,
        user=user,
        defaults={"role": Membership.Role.OWNER, "is_active": True},
    )

    for item in documents or []:
        uploaded = item.get("file")
        if not uploaded:
            continue
        validate_upload(uploaded, extensions=DOCUMENT_EXTENSIONS, max_size=MAX_DOCUMENT_SIZE)
        TenantDocument.objects.create(
            tenant=tenant,
            kind=item.get("kind") or TenantDocument.Kind.OTHER,
            title=(item.get("title") or "").strip(),
            file=uploaded,
            original_name=getattr(uploaded, "name", "") or "",
        )

    return tenant, user, owner_password


@transaction.atomic
def update_center(
    tenant,
    *,
    name=None,
    slug=None,
    plan=None,
    billing_cycle=None,
    monthly_price=None,
    licensed_from=None,
    licensed_until=None,
    includes_crm=None,
    includes_app=None,
    is_active=None,
    legal_name=None,
    legal_address=None,
    city=None,
    contact_phone=None,
    stir=None,
    director_name=None,
    contract_number=None,
    contract_signed_on=None,
    notes=None,
    owner_email=None,
    owner_phone=None,
    owner_password=None,
    owner_first_name=None,
    owner_last_name=None,
    documents=None,
    delete_document_ids=None,
):
    if name is not None:
        name = (name or "").strip()
        if not name:
            raise ValidationError({"name": "Укажите название учебного центра."})
        tenant.name = name

    if slug is not None:
        slug = (slug or "").strip()
        if slug:
            candidate = slugify(slug, allow_unicode=True).lower()
            if candidate and Tenant.objects.filter(slug=candidate).exclude(pk=tenant.pk).exists():
                raise ValidationError({"slug": "Такой slug уже занят."})
            tenant.slug = candidate or tenant.slug

    if plan is not None and plan != tenant.plan:
        plan_code, _plan_obj = resolve_plan(plan)
        tenant.plan = plan_code
    if billing_cycle is not None:
        tenant.billing_cycle = billing_cycle
    if monthly_price is not None:
        tenant.monthly_price = monthly_price
    if licensed_from is not None:
        tenant.licensed_from = licensed_from
    if licensed_until is not None:
        tenant.licensed_until = licensed_until
    if includes_crm is not None:
        tenant.includes_crm = includes_crm
    if includes_app is not None:
        tenant.includes_app = includes_app
    if not tenant.includes_crm and not tenant.includes_app:
        raise ValidationError("Подключите CRM, приложение или оба продукта.")
    if is_active is not None:
        tenant.is_active = is_active
    if legal_name is not None:
        tenant.legal_name = (legal_name or "").strip()
    if legal_address is not None:
        tenant.legal_address = (legal_address or "").strip()
    if city is not None:
        tenant.city = (city or "").strip()
    if contact_phone is not None:
        tenant.contact_phone = (contact_phone or "").strip()
    if stir is not None:
        tenant.stir = (stir or "").strip()
    if director_name is not None:
        tenant.director_name = (director_name or "").strip()
    if contract_number is not None:
        tenant.contract_number = (contract_number or "").strip()
    if contract_signed_on is not None:
        tenant.contract_signed_on = contract_signed_on
    if notes is not None:
        tenant.notes = (notes or "").strip()

    tenant.save()

    owner_membership = (
        Membership.objects.filter(tenant=tenant, role=Membership.Role.OWNER, is_active=True)
        .select_related("user")
        .first()
    )
    owner_changed = any(
        value is not None
        for value in (
            owner_email,
            owner_phone,
            owner_password,
            owner_first_name,
            owner_last_name,
        )
    )
    if owner_changed:
        email = (owner_email or "").strip().lower() or None if owner_email is not None else None
        phone = normalize_phone(owner_phone) if owner_phone is not None else None
        password = owner_password

        if owner_membership is None:
            if email is None and phone is None:
                raise ValidationError("Нужен email или телефон владельца центра.")
            if not password:
                raise ValidationError({"owner_password": "Задайте пароль владельцу центра."})
            user = None
            if email:
                user = User.objects.filter(email=email).first()
            if user is None and phone:
                user = User.objects.filter(phone=phone).first()
            if user is None:
                user = User.objects.create_user(
                    email=email,
                    phone=phone,
                    password=password,
                    first_name=(owner_first_name or "").strip(),
                    last_name=(owner_last_name or "").strip(),
                    must_change_password=True,
                )
            else:
                _claim_owner_account(user, tenant, password)
                if owner_first_name is not None:
                    user.first_name = (owner_first_name or "").strip()
                if owner_last_name is not None:
                    user.last_name = (owner_last_name or "").strip()
                if email and not user.email:
                    user.email = email
                if phone and not user.phone:
                    user.phone = phone
                user.save()
            Membership.objects.update_or_create(
                tenant=tenant,
                user=user,
                defaults={"role": Membership.Role.OWNER, "is_active": True},
            )
        else:
            user = owner_membership.user
            next_email = email if owner_email is not None else user.email
            next_phone = (phone or None) if owner_phone is not None else user.phone
            if not next_email and not next_phone:
                raise ValidationError("Нужен email или телефон владельца центра.")
            if next_email != user.email:
                if next_email and User.objects.filter(email=next_email).exclude(pk=user.pk).exists():
                    raise ValidationError({"owner_email": "Email уже используется."})
                user.email = next_email
            if next_phone != user.phone:
                if next_phone and User.objects.filter(phone=next_phone).exclude(pk=user.pk).exists():
                    raise ValidationError({"owner_phone": "Телефон уже используется."})
                user.phone = next_phone
            if owner_first_name is not None:
                user.first_name = (owner_first_name or "").strip()
            if owner_last_name is not None:
                user.last_name = (owner_last_name or "").strip()
            if password:
                user.set_password(password)
                user.must_change_password = True
            # A blocked account stays blocked: editing the centre's card must not unlock it.
            user.save()

    for doc_id in delete_document_ids or []:
        TenantDocument.objects.filter(tenant=tenant, pk=doc_id).delete()

    for item in documents or []:
        uploaded = item.get("file")
        if not uploaded:
            continue
        validate_upload(uploaded, extensions=DOCUMENT_EXTENSIONS, max_size=MAX_DOCUMENT_SIZE)
        kind = item.get("kind") or TenantDocument.Kind.OTHER
        TenantDocument.objects.filter(tenant=tenant, kind=kind).delete()
        TenantDocument.objects.create(
            tenant=tenant,
            kind=kind,
            title=(item.get("title") or "").strip(),
            file=uploaded,
            original_name=getattr(uploaded, "name", "") or "",
        )

    return tenant
