from django.contrib import admin

from .models import TeachingMaterial


@admin.register(TeachingMaterial)
class TeachingMaterialAdmin(admin.ModelAdmin):
    list_display = ("title", "group", "material_type", "status", "tenant")
    list_filter = ("material_type", "status", "tenant")
