from django.urls import path

from .batch import BatchView
from .files import SignedFileView
from .views import LiveHealthView, ReadyHealthView

urlpatterns = [
    path("batch", BatchView.as_view(), name="batch"),
    path("health/live", LiveHealthView.as_view(), name="health-live"),
    path("health/ready", ReadyHealthView.as_view(), name="health-ready"),
    path("files/<str:token>", SignedFileView.as_view(), name="signed-file"),
]
