from django.contrib import admin
from django.urls import path, include, re_path
from django.conf import settings
from django.http import FileResponse

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/tracking/", include("tracking.urls")),
    path("api/", include("tracking.operations_urls")),
]

if (settings.FRONTEND_DIST / "index.html").is_file():
    def dashboard(request):
        return FileResponse((settings.FRONTEND_DIST / "index.html").open("rb"), content_type="text/html")

    urlpatterns.append(re_path(r"^(?!api(?:/|$)|admin(?:/|$)|static/|assets/)[^.]*$", dashboard))
