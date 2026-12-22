"""Django admin sign-in with the same second step as the API."""

from django import forms
from django.contrib.admin.forms import AdminAuthenticationForm
from rest_framework.exceptions import APIException

from audit.models import record_platform

from .two_factor import check_sign_in


class TwoFactorAdminLoginForm(AdminAuthenticationForm):
    otp = forms.CharField(
        label="Код из приложения (если включён)",
        required=False,
        max_length=32,
        widget=forms.TextInput(attrs={"autocomplete": "one-time-code"}),
    )

    def clean(self):
        cleaned = super().clean()
        user = self.get_user()
        if user is not None:
            try:
                method = check_sign_in(user, cleaned.get("otp"))
            except APIException as exc:
                self.user_cache = None
                raise forms.ValidationError(str(exc.detail)) from exc
            if user.is_superuser:
                record_platform(
                    actor=user,
                    action="auth.login",
                    request=self.request,
                    changes={"second_step": method, "place": "django-admin"},
                )
        return cleaned
