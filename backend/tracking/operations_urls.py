from django.urls import include, path
from rest_framework.routers import SimpleRouter

from . import operations
from . import driver_portal
from .views import driver_location

router = SimpleRouter()
router.register("drivers", operations.DriverViewSet, basename="driver")
router.register("jeepneys", operations.JeepneyViewSet, basename="jeepney")
router.register("routes", operations.RouteViewSet, basename="route")
router.register("boundaries", operations.BoundaryViewSet, basename="boundary")
router.register("requests", operations.BorrowRequestViewSet, basename="borrow-request")

urlpatterns = [
    path("operator/profile/", operations.operator_profile),
    path("driver/profile/", operations.own_driver_profile),
    path("driver/profile/images/<slug:field>/", operations.own_driver_profile),
    path("driver/shifts/<int:pk>/", driver_portal.shift),
    path("driver/map/", driver_portal.map_catalog),
    path("driver/location/", driver_location),
    path("driver/register/", driver_portal.register, name="driver_register"),
    path("driver/portal/", driver_portal.portal),
    path("session/", operations.session, name="session_status"),
    path("session/login/", operations.sign_in, name="session_login"),
    path("session/logout/", operations.sign_out),
    path("dashboard/", operations.dashboard),
    path("", include(router.urls)),
]
