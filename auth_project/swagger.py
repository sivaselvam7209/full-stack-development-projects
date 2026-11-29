"""
OpenAPI schema view used for the Swagger and ReDoc pages (see urls.py).
"""

from drf_yasg import openapi
from drf_yasg.views import get_schema_view
from rest_framework import permissions

schema_view = get_schema_view(
    openapi.Info(
        title="Blog API",
        default_version="v1",
        description="API documentation for the Blog app: posts, images, comments and auth.",
    ),
    public=True,
    permission_classes=[permissions.AllowAny],
)
