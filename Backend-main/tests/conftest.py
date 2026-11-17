from datetime import date, timedelta

import pytest
from rest_framework.test import APIClient

from tenants.models import Membership, Tenant
from users.models import User


@pytest.fixture
def tenant(db):
    return Tenant.objects.create(name="Alpha Center", slug="alpha")


@pytest.fixture
def other_tenant(db):
    return Tenant.objects.create(name="Beta Center", slug="beta")


@pytest.fixture
def owner(db, tenant):
    user = User.objects.create_user(
        email="owner@example.com", phone="998901112233", password="StrongPass123"
    )
    Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.OWNER)
    return user


@pytest.fixture
def teacher_membership(db, tenant):
    user = User.objects.create_user(phone="998909998877", password="StrongPass123")
    return Membership.objects.create(tenant=tenant, user=user, role=Membership.Role.TEACHER)


@pytest.fixture
def api_client(owner, tenant):
    client = APIClient()
    client.force_authenticate(owner)
    client.credentials(HTTP_X_TENANT_ID=str(tenant.id))
    return client


@pytest.fixture
def academic_setup(tenant, teacher_membership):
    from academics.models import Course, Group, Room

    course = Course.objects.create(tenant=tenant, name="English")
    group = Group.objects.create(
        tenant=tenant,
        course=course,
        name="Beginner A",
        teacher=teacher_membership,
        capacity=10,
        start_date=date.today(),
        end_date=date.today() + timedelta(days=90),
        status=Group.Status.ACTIVE,
    )
    room = Room.objects.create(tenant=tenant, name="Room 1", capacity=12)
    return course, group, room


@pytest.fixture
def alpha(db):
    return Tenant.objects.create(name="Alpha Center", slug="alpha")


@pytest.fixture
def beta(db):
    return Tenant.objects.create(name="Beta Center", slug="beta")
