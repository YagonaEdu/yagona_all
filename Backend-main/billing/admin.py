from django.contrib import admin

from core.admin import TenantAdmin

from .models import (
    Invoice,
    LessonCreditLedger,
    Payment,
    PaymentEvent,
    StudentSubscription,
    SubscriptionPlan,
)


class ImmutableFinancialAdmin(TenantAdmin):
    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Invoice)
class InvoiceAdmin(ImmutableFinancialAdmin):
    list_display = ["number", "tenant", "student", "amount", "paid_amount", "status", "due_at"]
    list_filter = ["tenant", "status", "currency"]
    search_fields = ["number", "student__full_name"]


@admin.register(Payment)
class PaymentAdmin(ImmutableFinancialAdmin):
    list_display = ["invoice", "tenant", "amount", "method", "status", "paid_at"]
    list_filter = ["tenant", "method", "status"]


admin.site.register(SubscriptionPlan, TenantAdmin)
admin.site.register(StudentSubscription, TenantAdmin)
admin.site.register(LessonCreditLedger, ImmutableFinancialAdmin)
admin.site.register(PaymentEvent, ImmutableFinancialAdmin)
