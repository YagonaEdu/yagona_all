"""Regression tests for the security review of 2026-10-09 (account takeover, role escalation,
login bypass and brute force, mutable payments, settings exposure, unsafe uploads)."""

from decimal import Decimal

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from rest_framework.test import APIClient

from tenants.models import Membership
from users.models import User

PW = "StrongPass123"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
PDF = b"%PDF-1.4\n" + b"0" * 64


def member(tenant, role, email=None, phone=None):
    user = User.objects.create_user(email=email, phone=phone, password=PW)
    return Membership.objects.create(tenant=tenant, user=user, role=role)


def client_for(user, tenant):
    client = APIClient()
    client.force_authenticate(user)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    return client


def login(identifier, password):
    return APIClient().post(
        "/api/v1/auth/token", {"identifier": identifier, "password": password}, format="json"
    )


def new_student(admin, tenant, **data):
    return client_for(admin.user, tenant).post("/api/v1/students", data, format="json")


# ── staff: only the owner changes roles, status and pay ─────────────────────────


def test_accountant_cannot_promote_self_or_touch_others(alpha):
    owner = member(alpha, Membership.Role.OWNER, email="own@a.test")
    accountant = member(alpha, Membership.Role.ACCOUNTANT, email="acc@a.test")
    teacher = member(alpha, Membership.Role.TEACHER, email="t@a.test")
    client = client_for(accountant.user, alpha)

    assert (
        client.patch(f"/api/v1/staff/{accountant.id}", {"role": "owner"}, format="json").status_code
        == 403
    )
    assert (
        client.patch(f"/api/v1/staff/{owner.id}", {"is_active": False}, format="json").status_code
        == 403
    )
    assert (
        client.patch(f"/api/v1/staff/{teacher.id}", {"salary_rate": "1"}, format="json").status_code
        == 403
    )
    accountant.refresh_from_db()
    owner.refresh_from_db()
    assert accountant.role == Membership.Role.ACCOUNTANT and owner.is_active
    # Renaming one's own position stays allowed.
    response = client.patch(
        f"/api/v1/staff/{accountant.id}", {"position": "Бухгалтер"}, format="json"
    )
    assert response.status_code == 200


def test_owner_manages_staff_but_keeps_an_owner(alpha):
    owner = member(alpha, Membership.Role.OWNER, email="own@a.test")
    teacher = member(alpha, Membership.Role.TEACHER, email="t@a.test")
    client = client_for(owner.user, alpha)

    response = client.patch(
        f"/api/v1/staff/{teacher.id}", {"role": "admin", "salary_rate": "500000"}, format="json"
    )
    assert response.status_code == 200
    assert (
        client.patch(f"/api/v1/staff/{teacher.id}", {"role": "student"}, format="json").status_code
        == 400
    )
    # Own role / status cannot be changed, and the last active owner cannot disappear.
    assert (
        client.patch(f"/api/v1/staff/{owner.id}", {"role": "admin"}, format="json").status_code
        == 400
    )
    assert (
        client.patch(f"/api/v1/staff/{owner.id}", {"is_active": False}, format="json").status_code
        == 400
    )


# ── student logins never take over someone else's account ──────────────────────


def test_student_with_superuser_email_is_refused(alpha):
    root = User.objects.create_superuser(email="root@platform.test", password="RootSecret!234")
    admin = member(alpha, Membership.Role.ADMIN, email="adm@a.test")
    response = new_student(
        admin, alpha, full_name="Fake", phone="+998931234567", email="root@platform.test"
    )
    assert response.status_code == 400
    root.refresh_from_db()
    assert root.check_password("RootSecret!234")


def test_student_account_from_another_centre_keeps_its_password(alpha, beta):
    admin_b = member(beta, Membership.Role.ADMIN, email="adm@b.test")
    created = new_student(admin_b, beta, full_name="Victim", phone="+998977777777")
    assert created.status_code == 201
    temp_b = created.json()["temporary_password"]

    admin_a = member(alpha, Membership.Role.ADMIN, email="adm@a.test")
    copy = new_student(admin_a, alpha, full_name="Copy", phone="+998977777777")
    assert copy.status_code == 201
    assert "temporary_password" not in copy.json()
    # The real owner of the account still signs in with their password…
    assert login("+998977777777", temp_b).status_code == 200
    # …and centre A cannot set a new one for this shared account.
    response = client_for(admin_a.user, alpha).patch(
        f"/api/v1/students/{copy.json()['id']}", {"password": "NewSecret123"}, format="json"
    )
    assert response.status_code == 400
    assert login("+998977777777", "NewSecret123").status_code != 200


# ── login: the typed password must be right; brute force is throttled ──────────


def test_default_student_password_must_be_typed(alpha):
    admin = member(alpha, Membership.Role.ADMIN, email="adm@a.test")
    created = new_student(admin, alpha, full_name="Student", phone="+998911111111")
    assert created.status_code == 201
    temp = created.json()["temporary_password"]

    assert login("+998911111111", "x").status_code != 200
    assert login("+998911111111", "Alpha Center").status_code != 200
    assert login("+998911111111", temp).status_code == 200
    # The old guessable scheme (phone + centre name) no longer signs anyone in.
    assert login("+998911111111", "+998911111111Alpha Center").status_code != 200
    assert login("+998911111111", "998911111111 Alpha Center").status_code != 200
    failed = login("+998911111111", "wrong")
    assert "телефон + название" not in failed.content.decode()


def test_login_is_throttled_per_account(alpha, monkeypatch):
    from users.throttles import LoginIdentifierThrottle

    member(alpha, Membership.Role.OWNER, email="own@a.test")
    monkeypatch.setattr(LoginIdentifierThrottle, "THROTTLE_RATES", {"login_identifier": "5/min"})
    cache.clear()
    codes = [login("own@a.test", f"wrong{i}").status_code for i in range(7)]
    cache.clear()
    assert codes[:5] == [403] * 5
    assert codes[-1] == 429


# ── payments are not edited after the fact ──────────────────────────────────────


def test_payment_cannot_be_patched(alpha):
    from billing.models import Invoice, Payment
    from students.models import Student

    admin = member(alpha, Membership.Role.ADMIN, email="adm@a.test")
    student = Student.objects.create(tenant=alpha, full_name="S", phone="+998922222222")
    invoice = Invoice.objects.create(
        tenant=alpha, student=student, number="INV-1", amount=Decimal("100"), due_at=timezone.now()
    )
    client = client_for(admin.user, alpha)
    created = client.post(
        "/api/v1/payments",
        {"invoice": str(invoice.id), "amount": "100", "method": "cash", "idempotency_key": "k1"},
        format="json",
    )
    assert created.status_code == 201, created.content
    payment_id = created.json()["id"]
    assert (
        client.patch(f"/api/v1/payments/{payment_id}", {"amount": "1"}, format="json").status_code
        == 405
    )
    assert Payment.objects.get(pk=payment_id).amount == Decimal("100")


# ── centre settings: contract, documents and owner contacts are the owner's ────


def test_settings_details_are_owner_only(alpha):
    member(alpha, Membership.Role.OWNER, email="own@a.test", phone="+998944444444")
    owner = Membership.objects.get(tenant=alpha, role=Membership.Role.OWNER)
    teacher = member(alpha, Membership.Role.TEACHER, email="t@a.test")
    accountant = member(alpha, Membership.Role.ACCOUNTANT, email="acc@a.test")

    for staff in (teacher, accountant):
        data = client_for(staff.user, alpha).get("/api/v1/tenant/settings").json()
        for hidden in ("owner", "documents", "subscription", "contract_number"):
            assert hidden not in data, (staff.role, hidden)
        assert "name" in data and "logo_url" in data
    assert "stir" in client_for(accountant.user, alpha).get("/api/v1/tenant/settings").json()
    assert "stir" not in client_for(teacher.user, alpha).get("/api/v1/tenant/settings").json()
    assert "documents" in client_for(owner.user, alpha).get("/api/v1/tenant/settings").json()


# ── uploads: content must match the file type ─────────────────────────────────


def test_logo_must_be_a_real_image(alpha, settings, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path)
    owner = member(alpha, Membership.Role.OWNER, email="own@a.test")
    client = client_for(owner.user, alpha)
    page = SimpleUploadedFile("x.html", b"<script>alert(1)</script>", "text/html")
    assert (
        client.patch("/api/v1/tenant/settings", {"logo": page}, format="multipart").status_code
        == 400
    )
    fake = SimpleUploadedFile("x.png", b"<svg onload=alert(1)>", "image/png")
    assert (
        client.patch("/api/v1/tenant/settings", {"logo": fake}, format="multipart").status_code
        == 400
    )
    real = SimpleUploadedFile("logo.png", PNG, "image/png")
    assert (
        client.patch("/api/v1/tenant/settings", {"logo": real}, format="multipart").status_code
        == 200
    )


def test_material_file_needs_a_known_matching_type(alpha, settings, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path)
    owner = member(alpha, Membership.Role.OWNER, email="own@a.test")
    client = client_for(owner.user, alpha)

    def upload(name, content):
        return client.post(
            "/api/v1/materials",
            {"title": "m", "material_type": "file", "file": SimpleUploadedFile(name, content)},
            format="multipart",
        )

    assert upload("page", b"<html><script>alert(1)</script></html>").status_code == 400
    assert upload("notes.pdf", b"<html></html>").status_code == 400
    assert upload("notes.txt", b"<html><script>alert(1)</script></html>").status_code == 400
    assert upload("notes.pdf", PDF).status_code == 201


def test_material_file_is_a_signed_link(alpha, settings, tmp_path):
    settings.MEDIA_ROOT = str(tmp_path)
    owner = member(alpha, Membership.Role.OWNER, email="own@a.test")
    client = client_for(owner.user, alpha)
    created = client.post(
        "/api/v1/materials",
        {"title": "m", "material_type": "file", "file": SimpleUploadedFile("notes.pdf", PDF)},
        format="multipart",
    )
    assert created.status_code == 201, created.content
    link = created.json()["file"]
    assert "/media/" not in link and "/files/" in link
    path = link.split("testserver", 1)[-1]
    assert APIClient().get(path).status_code == 200
    assert APIClient().get(path[:-3] + "xyz").status_code == 404
