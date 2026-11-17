from django import forms
from django.contrib import admin, messages
from rest_framework.exceptions import ValidationError as APIValidationError

from core.admin import TenantAdmin

from .models import Guardian, Student, StudentGuardian
from .services import provision_student_login, temporary_student_password


def _api_error_text(exc):
    detail = getattr(exc, "detail", exc)
    if isinstance(detail, dict):
        parts = []
        for key, value in detail.items():
            if isinstance(value, list | tuple):
                parts.append(f"{key}: {', '.join(str(item) for item in value)}")
            else:
                parts.append(f"{key}: {value}")
        return "; ".join(parts)
    return str(detail)


class StudentAdminForm(forms.ModelForm):
    password1 = forms.CharField(
        label="Новый пароль",
        required=False,
        widget=forms.PasswordInput(attrs={"autocomplete": "new-password"}),
        help_text="Оставьте пустым, чтобы не менять текущий пароль.",
    )
    password2 = forms.CharField(
        label="Повтор пароля",
        required=False,
        widget=forms.PasswordInput(attrs={"autocomplete": "new-password"}),
    )
    reset_temporary = forms.BooleanField(
        label="Сбросить на временный пароль",
        required=False,
        help_text="Временный пароль: телефон ученика + название учебного центра, без пробела.",
    )

    class Meta:
        model = Student
        fields = [
            "tenant",
            "full_name",
            "birth_date",
            "phone",
            "email",
            "status",
            "notes",
            "user",
        ]

    def clean(self):
        cleaned = super().clean()
        password1 = cleaned.get("password1") or ""
        password2 = cleaned.get("password2") or ""
        if password1 or password2:
            if password1 != password2:
                self.add_error("password2", "Пароли не совпадают.")
        if cleaned.get("reset_temporary") and (password1 or password2):
            self.add_error("reset_temporary", "Либо новый пароль, либо сброс на временный.")
        return cleaned


@admin.register(Student)
class StudentAdmin(TenantAdmin):
    form = StudentAdminForm
    list_display = ["full_name", "tenant", "phone", "email", "status", "has_login", "updated_at"]
    list_filter = ["tenant", "status"]
    search_fields = ["full_name", "phone", "email"]
    readonly_fields = ["user", "created_at", "updated_at"]
    autocomplete_fields = []
    fieldsets = (
        ("Учебный центр", {"fields": ("tenant",)}),
        (
            "Ученик",
            {"fields": ("full_name", "birth_date", "phone", "email", "status", "notes")},
        ),
        (
            "Вход в кабинет",
            {
                "fields": ("user", "password1", "password2", "reset_temporary"),
                "description": (
                    "Пароль хранится в аккаунте входа. Пустые поля пароля ничего не меняют."
                ),
            },
        ),
        ("Служебное", {"fields": ("created_at", "updated_at")}),
    )
    add_fieldsets = (
        ("Учебный центр", {"fields": ("tenant",)}),
        (
            "Ученик",
            {"fields": ("full_name", "birth_date", "phone", "email", "status", "notes")},
        ),
        (
            "Вход в кабинет",
            {
                "fields": ("password1", "password2"),
                "description": (
                    "Если пароль не указать, будет временный: телефон + название центра."
                ),
            },
        ),
    )

    def get_queryset(self, request):
        return super().get_queryset(request).select_related("tenant", "user")

    def get_fieldsets(self, request, obj=None):
        if obj is None:
            return self.add_fieldsets
        return super().get_fieldsets(request, obj)

    @admin.display(boolean=True, description="Есть логин")
    def has_login(self, obj):
        return bool(obj.user_id)

    def save_model(self, request, obj, form, change):
        super().save_model(request, obj, form, change)
        password1 = form.cleaned_data.get("password1") or ""
        reset = form.cleaned_data.get("reset_temporary")
        password = password1
        if reset or (not change and not password):
            try:
                password = temporary_student_password(obj)
            except APIValidationError as exc:
                self.message_user(request, _api_error_text(exc), level=messages.ERROR)
                return
        if not password:
            return
        try:
            provision_student_login(obj, password)
        except APIValidationError as exc:
            self.message_user(request, _api_error_text(exc), level=messages.ERROR)
            return
        if reset or not password1:
            self.message_user(
                request, f"Временный пароль ученика: {password}", level=messages.WARNING
            )
        else:
            self.message_user(request, "Пароль ученика обновлён.", level=messages.SUCCESS)


@admin.register(Guardian)
class GuardianAdmin(TenantAdmin):
    list_display = ["full_name", "tenant", "phone", "email"]
    list_filter = ["tenant"]
    search_fields = ["full_name", "phone", "email"]


@admin.register(StudentGuardian)
class StudentGuardianAdmin(TenantAdmin):
    list_display = ["student", "guardian", "relationship", "is_primary", "tenant"]
    list_filter = ["tenant", "is_primary"]
    search_fields = ["student__full_name", "guardian__full_name"]
