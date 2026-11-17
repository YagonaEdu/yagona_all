from django.db import transaction
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from academics.models import Group
from core.viewsets import TenantModelViewSet
from tenants.entitlements import FEATURE_CRM
from tenants.models import Membership

from .models import Lead, LeadStage, Tag
from .serializers import (
    LeadActivitySerializer,
    LeadConvertSerializer,
    LeadSerializer,
    LeadStageSerializer,
    TagSerializer,
)
from .services import convert_lead

CRM_ROLES = [Membership.Role.OWNER, Membership.Role.ADMIN]


class LeadStageViewSet(TenantModelViewSet):
    queryset = LeadStage.objects.all()
    serializer_class = LeadStageSerializer
    allowed_roles = CRM_ROLES
    required_feature = FEATURE_CRM

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        stage = self.get_object()
        remaining = LeadStage.objects.filter(tenant=request.tenant).exclude(pk=stage.pk).count()
        if remaining == 0:
            raise ValidationError({"stage": "Нельзя удалить последнюю категорию воронки."})

        leads = Lead.objects.filter(tenant=request.tenant, stage=stage)
        lead_count = leads.count()
        move_to = request.query_params.get("move_to") or request.data.get("move_to")
        if lead_count:
            if not move_to:
                raise ValidationError(
                    {
                        "stage": (
                            f"В категории «{stage.name}» есть {lead_count} сделок. "
                            "Укажите категорию для переноса (move_to) "
                            "или сначала перенесите сделки."
                        ),
                        "lead_count": lead_count,
                    }
                )
            target = (
                LeadStage.objects.filter(tenant=request.tenant, id=move_to)
                .exclude(pk=stage.pk)
                .first()
            )
            if target is None:
                raise ValidationError({"move_to": "Целевая категория не найдена."})
            leads.update(stage=target)

        stage.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class TagViewSet(TenantModelViewSet):
    queryset = Tag.objects.all()
    serializer_class = TagSerializer
    allowed_roles = CRM_ROLES
    required_feature = FEATURE_CRM


class LeadViewSet(TenantModelViewSet):
    queryset = Lead.objects.select_related(
        "stage", "assigned_to", "converted_student"
    ).prefetch_related("tags")
    serializer_class = LeadSerializer
    allowed_roles = CRM_ROLES
    required_feature = FEATURE_CRM
    filterset_fields = ["stage", "source", "assigned_to", "converted_student"]
    search_fields = ["full_name", "phone", "email"]
    ordering_fields = ["created_at", "updated_at", "next_follow_up_at", "full_name"]

    @action(detail=True, methods=["get", "post"])
    def activities(self, request, pk=None):
        lead = self.get_object()
        if request.method == "GET":
            items = lead.activities.filter(tenant=request.tenant)
            return Response(LeadActivitySerializer(items, many=True).data)
        serializer = LeadActivitySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        activity = serializer.save(tenant=request.tenant, lead=lead, created_by=request.user)
        return Response(LeadActivitySerializer(activity).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def convert(self, request, pk=None):
        serializer = LeadConvertSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        group = None
        if group_id := serializer.validated_data.get("group_id"):
            group = Group.objects.filter(tenant=request.tenant, id=group_id).first()
            if group is None:
                return Response({"group_id": ["Group not found."]}, status=400)
        student = convert_lead(
            lead=self.get_object(), actor=request.user, request=request, group=group
        )
        from students.serializers import StudentSerializer

        return Response(StudentSerializer(student).data, status=status.HTTP_201_CREATED)
