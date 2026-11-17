from datetime import date

from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import Course, Enrollment, Group
from notifications.models import CenterNotification, CenterNotificationRecipient, DeviceToken
from students.models import Student
from tenants.models import Membership, Tenant
from users.models import User


class NotificationApiTests(APITestCase):
    def setUp(self):
        self.tenant = Tenant.objects.create(name="Alpha Center", slug="alpha")
        self.other_tenant = Tenant.objects.create(name="Beta Center", slug="beta")
        self.owner = User.objects.create_user(
            email="owner@example.com", phone="998901112233", password="StrongPass123"
        )
        Membership.objects.create(tenant=self.tenant, user=self.owner, role=Membership.Role.OWNER)
        self.course = Course.objects.create(tenant=self.tenant, name="English")
        self.group = Group.objects.create(
            tenant=self.tenant,
            course=self.course,
            name="Beginner A",
            capacity=10,
            status=Group.Status.ACTIVE,
        )
        student_user = User.objects.create_user(phone="998909990099", password="StrongPass123")
        self.student = Student.objects.create(
            tenant=self.tenant,
            full_name="Kid Student",
            phone="+998909990099",
            user=student_user,
            status=Student.Status.ACTIVE,
        )
        Membership.objects.create(
            tenant=self.tenant, user=student_user, role=Membership.Role.STUDENT
        )
        Enrollment.objects.create(
            tenant=self.tenant,
            student=self.student,
            group=self.group,
            status=Enrollment.Status.ACTIVE,
            joined_at=date.today(),
        )
        self.client.force_authenticate(self.owner)
        self.client.credentials(HTTP_X_TENANT_ID=str(self.tenant.id))

    def test_owner_can_send_to_group(self):
        response = self.client.post(
            "/api/v1/notifications/send",
            {
                "title": "Изменение расписания",
                "message": "Завтра занятие начнётся в 11:00",
                "recipient_type": "group",
                "group_id": str(self.group.id),
                "category": "schedule",
                "priority": "normal",
                "send_push": False,
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["recipients_count"], 1)
        self.assertEqual(CenterNotification.objects.count(), 1)
        self.assertEqual(CenterNotificationRecipient.objects.count(), 1)

    def test_student_cannot_send(self):
        self.client.force_authenticate(self.student.user)
        response = self.client.post(
            "/api/v1/notifications/send",
            {
                "title": "Test",
                "message": "Body",
                "recipient_type": "group",
                "group_id": str(self.group.id),
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_student_inbox_unread_and_read(self):
        send = self.client.post(
            "/api/v1/notifications/send",
            {
                "title": "Напоминание",
                "message": "Не забудьте оплатить обучение.",
                "recipient_type": "student",
                "student_ids": [str(self.student.id)],
                "category": "announcement",
            },
            format="json",
        )
        self.assertEqual(send.status_code, status.HTTP_201_CREATED)
        notification_id = send.data["id"]

        self.client.force_authenticate(self.student.user)
        unread = self.client.get("/api/v1/notifications/unread-count")
        self.assertEqual(unread.data["count"], 1)

        inbox = self.client.get("/api/v1/notifications")
        self.assertEqual(len(inbox.data["results"]), 1)
        self.assertFalse(inbox.data["results"][0]["read"])

        read = self.client.post(f"/api/v1/notifications/{notification_id}/read")
        self.assertTrue(read.data["read"])
        unread_after = self.client.get("/api/v1/notifications/unread-count")
        self.assertEqual(unread_after.data["count"], 0)

    def test_cross_tenant_group_rejected(self):
        foreign_course = Course.objects.create(tenant=self.other_tenant, name="Foreign")
        foreign_group = Group.objects.create(
            tenant=self.other_tenant,
            course=foreign_course,
            name="Foreign Group",
            capacity=10,
        )
        response = self.client.post(
            "/api/v1/notifications/send",
            {
                "title": "Hack",
                "message": "Cross tenant",
                "recipient_type": "group",
                "group_id": str(foreign_group.id),
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_device_registration(self):
        self.client.force_authenticate(self.student.user)
        created = self.client.post(
            "/api/v1/notifications/devices",
            {"token": "abc123", "platform": "android"},
            format="json",
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        deleted = self.client.delete(f"/api/v1/notifications/devices/{created.data['id']}")
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(DeviceToken.objects.get(token="abc123").is_active)

    def test_duplicate_student_recipients_removed(self):
        response = self.client.post(
            "/api/v1/notifications/send",
            {
                "title": "Dup",
                "message": "Dup",
                "recipient_type": "students",
                "student_ids": [str(self.student.id), str(self.student.id)],
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["recipients_count"], 1)
