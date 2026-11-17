from django.db import transaction
from rest_framework import serializers

from users.models import is_plausible_phone, normalize_phone

from .models import Guardian, Student, StudentGuardian
from .services import provision_student_login, temporary_student_password


class StudentSerializer(serializers.ModelSerializer):
    temporary_password = serializers.CharField(read_only=True)
    password = serializers.CharField(write_only=True, required=False, allow_blank=True)
    reset_temporary = serializers.BooleanField(write_only=True, required=False)

    class Meta:
        model = Student
        fields = [
            "id",
            "full_name",
            "birth_date",
            "phone",
            "email",
            "status",
            "notes",
            "password",
            "reset_temporary",
            "temporary_password",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["created_at", "updated_at", "temporary_password"]

    def validate(self, attrs):
        creating = self.instance is None
        phone = attrs.get("phone", getattr(self.instance, "phone", None))
        password = attrs.get("password") or ""
        reset = attrs.get("reset_temporary")
        if creating and not phone:
            raise serializers.ValidationError({"phone": "Телефон нужен для входа студента."})
        if phone and not is_plausible_phone(phone):
            raise serializers.ValidationError(
                {"phone": "Проверьте номер телефона: нужно 9–15 цифр."}
            )
        # The database allows one student per phone in a centre; say so instead of a 500.
        request = self.context.get("request")
        tenant = getattr(request, "tenant", None)
        normalized = normalize_phone(phone) if phone else None
        if tenant is not None and normalized:
            duplicate = Student.objects.filter(tenant=tenant, phone=normalized)
            if self.instance is not None:
                duplicate = duplicate.exclude(pk=self.instance.pk)
            existing = duplicate.first()
            if existing:
                raise serializers.ValidationError(
                    {"phone": f"Ученик с этим телефоном уже есть: «{existing.full_name}»."}
                )
        if password and reset:
            raise serializers.ValidationError(
                {"reset_temporary": "Либо новый пароль, либо сброс на временный."}
            )
        if password and len(password) < 8:
            raise serializers.ValidationError(
                {"password": "Пароль должен быть не короче 8 символов."}
            )
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        # Card and login are created together: if the login fails, no orphan card stays.
        validated_data.pop("password", None)
        validated_data.pop("reset_temporary", None)
        student = super().create(validated_data)
        password = temporary_student_password(student)
        user = provision_student_login(student, password)
        if user.temporary_password_set:
            student.temporary_password = password
        return student

    @transaction.atomic
    def update(self, instance, validated_data):
        password = validated_data.pop("password", None) or ""
        reset = validated_data.pop("reset_temporary", False)
        student = super().update(instance, validated_data)
        if reset:
            password = temporary_student_password(student)
        if password:
            provision_student_login(student, password)
            if reset:
                student.temporary_password = password
        return student

    def to_representation(self, instance):
        data = super().to_representation(instance)
        temp = getattr(instance, "temporary_password", None)
        if temp:
            data["temporary_password"] = temp
        else:
            data.pop("temporary_password", None)
        return data


class GuardianSerializer(serializers.ModelSerializer):
    class Meta:
        model = Guardian
        fields = ["id", "full_name", "phone", "email", "created_at", "updated_at"]
        read_only_fields = ["created_at", "updated_at"]


class StudentGuardianSerializer(serializers.ModelSerializer):
    class Meta:
        model = StudentGuardian
        fields = ["id", "student", "guardian", "relationship", "is_primary"]

    def validate(self, attrs):
        tenant = self.context["request"].tenant
        student = attrs.get("student", getattr(self.instance, "student", None))
        guardian = attrs.get("guardian", getattr(self.instance, "guardian", None))
        if student is None or guardian is None:
            raise serializers.ValidationError("Student and guardian are required.")
        if student.tenant_id != tenant.id or guardian.tenant_id != tenant.id:
            raise serializers.ValidationError(
                "Student and guardian must belong to the active tenant."
            )
        return attrs
