import secrets

from rest_framework.exceptions import ValidationError

from tenants.models import NON_STAFF_ROLES, Membership
from users.models import User, normalize_phone

# No look-alike characters (0/O, 1/l/I): the admin reads the password out to the student.
TEMP_PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
TEMP_PASSWORD_LENGTH = 10


def temporary_student_password(student):
    """A random one-time password, shown to the admin once. Never derived from public data
    (phone, centre name): those are known to anyone and would let them sign in as the student."""
    if not normalize_phone(student.phone):
        raise ValidationError({"phone": "Телефон нужен, чтобы выдать временный пароль."})
    return "".join(secrets.choice(TEMP_PASSWORD_ALPHABET) for _ in range(TEMP_PASSWORD_LENGTH))


def linked_student(request):
    membership = getattr(request, "membership", None)
    if not membership or membership.role != Membership.Role.STUDENT:
        return None
    from .models import Student

    return Student.objects.filter(tenant=request.tenant, user=request.user).first()


def split_full_name(full_name):
    parts = [part for part in (full_name or "").split() if part]
    if not parts:
        return "", ""
    return parts[0], " ".join(parts[1:])


def find_student_login_user(*, phone=None, email=None):
    phone = normalize_phone(phone) if phone else None
    email = (email or "").strip().lower() or None
    user = None
    if phone:
        user = User.objects.filter(phone=phone).first()
    if user is None and email and phone:
        user = User.objects.filter(email=email).first()
        if user is not None and user.phone and user.phone != phone:
            # Anyone can type an email: it alone never links someone else's account.
            raise ValidationError({"email": "Этот email уже занят другим аккаунтом."})
    return user


def assert_user_available_for_student(student, user):
    """One login account can belong to at most one student per tenant."""
    from .models import Student

    if user is None:
        return
    existing = (
        Student.objects.filter(tenant=student.tenant, user=user).exclude(pk=student.pk).first()
    )
    if existing:
        raise ValidationError(
            {
                "phone": (
                    f"Этот телефон/email уже привязан к ученику «{existing.full_name}». "
                    "Откройте существующую карточку или смените контакт у лида."
                )
            }
        )


def account_is_private_to(user, tenant):
    """The centre may set this account's password only if the account is used by nobody else:
    not a platform admin, and no membership in any other centre."""
    if user.is_superuser or user.is_staff:
        return False
    if Membership.objects.filter(user=user).exclude(tenant=tenant).exists():
        return False
    if Membership.objects.filter(user=user, tenant=tenant).exists():
        return True  # created for this centre: the admin may re-issue the temporary password
    # An account outside every centre that someone already signs in to with their own password
    # is not ours to reset: link it and let the person use the password they have.
    return user.last_login is None or not user.has_usable_password()


def _mark_temporary_password(user, password_set):
    """Remember that a temporary password was handed out: the person must replace it."""
    user.temporary_password_set = password_set
    if password_set and not user.must_change_password:
        user.must_change_password = True
        user.save(update_fields=["must_change_password"])


def provision_student_login(student, password=None):
    """Create or link the student's login. Sets user.temporary_password_set when the password
    was (re)set here; an account shared with another centre keeps its own password."""
    phone = normalize_phone(student.phone)
    email = (student.email or "").strip().lower() or None
    if not phone:
        raise ValidationError({"phone": "Телефон нужен, чтобы студент мог войти."})
    if not password:
        password = temporary_student_password(student)

    first_name, last_name = split_full_name(student.full_name)
    user = student.user
    password_set = False
    if user is None:
        user = find_student_login_user(phone=phone, email=email)
        if user is None:
            user = User.objects.create_user(
                email=email,
                phone=phone,
                password=password,
                first_name=first_name,
                last_name=last_name,
            )
            password_set = True
        else:
            staff_roles = Membership.objects.filter(user=user).exclude(role__in=NON_STAFF_ROLES)
            if user.is_superuser or user.is_staff or staff_roles.exists():
                raise ValidationError(
                    {"phone": "Этот телефон или email уже используется сотрудником."}
                )
            assert_user_available_for_student(student, user)
            if account_is_private_to(user, student.tenant):
                user.set_password(password)
                password_set = True
            if not user.first_name:
                user.first_name = first_name
                user.last_name = last_name
            if phone and not user.phone:
                user.phone = phone
            if email and not user.email:
                user.email = email
            user.save()
        assert_user_available_for_student(student, user)
        student.user = user
        student.save(update_fields=["user", "updated_at"])
    else:
        assert_user_available_for_student(student, user)
        if not account_is_private_to(user, student.tenant):
            raise ValidationError(
                {
                    "password": (
                        "Ученик входит в этот аккаунт и в другом учебном центре — "
                        "пароль и контакты для входа он меняет сам в своём кабинете."
                    )
                }
            )
        user.set_password(password)
        password_set = True
        if phone:
            user.phone = phone
        if email:
            user.email = email
        user.first_name = first_name or user.first_name
        user.last_name = last_name or user.last_name
        user.save()

    Membership.objects.update_or_create(
        tenant=student.tenant,
        user=user,
        defaults={"role": Membership.Role.STUDENT, "is_active": True},
    )
    _mark_temporary_password(user, password_set)
    return user


def active_group_ids(student):
    """Groups a student currently studies in (active enrollments only)."""
    from academics.models import Enrollment

    return Enrollment.objects.filter(student=student, status=Enrollment.Status.ACTIVE).values_list(
        "group_id", flat=True
    )


def temporary_guardian_password(guardian):
    if not normalize_phone(guardian.phone):
        raise ValidationError({"phone": "Телефон нужен, чтобы выдать родителю вход."})
    return "".join(secrets.choice(TEMP_PASSWORD_ALPHABET) for _ in range(TEMP_PASSWORD_LENGTH))


def provision_guardian_login(guardian, password):
    """Give a parent a login to the parent cabinet of this centre (role "parent").

    The login is the parent's phone. An account already used here by staff or a student, or a
    platform account, is never reused: one membership per centre, and a parent must not become
    staff or a student by a typed phone. Sets user.temporary_password_set like
    provision_student_login.
    """
    from .models import Guardian

    phone = normalize_phone(guardian.phone)
    if not phone:
        raise ValidationError({"phone": "Телефон нужен, чтобы выдать родителю вход."})
    tenant = guardian.tenant
    user = guardian.user or User.objects.filter(phone=phone).first()
    password_set = False
    if user is not None:
        if user.is_superuser or user.is_staff:
            raise ValidationError({"phone": "Этот телефон нельзя использовать для входа родителя."})
        if not user.is_active:
            raise ValidationError(
                {"phone": "Этот аккаунт заблокирован. Обратитесь к администратору платформы."}
            )
        here = Membership.objects.filter(tenant=tenant, user=user).first()
        if here is not None and here.role != Membership.Role.PARENT:
            student = user.student_profiles.filter(tenant=tenant).first()
            if student is not None:
                message = (
                    f"По этому телефону уже входит ученик «{student.full_name}». "
                    "Укажите у родителя его собственный номер."
                )
            else:
                message = "Этот телефон уже используется сотрудником центра."
            raise ValidationError({"phone": message})
        other = Guardian.objects.filter(tenant=tenant, user=user).exclude(pk=guardian.pk).first()
        if other is not None:
            raise ValidationError(
                {"phone": f"Этот вход уже выдан родителю «{other.full_name}»."}
            )
        if account_is_private_to(user, tenant):
            user.set_password(password)
            password_set = True
        if not user.first_name:
            user.first_name, user.last_name = split_full_name(guardian.full_name)
        if not user.phone:
            user.phone = phone
        user.save()
    else:
        first_name, last_name = split_full_name(guardian.full_name)
        user = User.objects.create_user(
            email=None,
            phone=phone,
            password=password,
            first_name=first_name,
            last_name=last_name,
        )
        password_set = True

    if guardian.user_id != user.pk:
        guardian.user = user
        guardian.save(update_fields=["user", "updated_at"])
    Membership.objects.update_or_create(
        tenant=tenant,
        user=user,
        defaults={"role": Membership.Role.PARENT, "is_active": True},
    )
    _mark_temporary_password(user, password_set)
    return user


def revoke_guardian_login(guardian):
    """Close the parent cabinet for this centre; the account itself stays (other centres)."""
    if guardian.user_id is None:
        return
    Membership.objects.filter(
        tenant=guardian.tenant, user_id=guardian.user_id, role=Membership.Role.PARENT
    ).delete()
    guardian.user = None
    guardian.save(update_fields=["user", "updated_at"])


def guardian_has_access(guardian):
    return bool(
        guardian.user_id
        and Membership.objects.filter(
            tenant_id=guardian.tenant_id,
            user_id=guardian.user_id,
            role=Membership.Role.PARENT,
            is_active=True,
        ).exists()
    )
