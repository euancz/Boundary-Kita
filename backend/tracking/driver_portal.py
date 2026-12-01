from datetime import date

from django.contrib.auth import login
from django.core import signing
from django.contrib.auth.forms import UserCreationForm
from django.db import IntegrityError, transaction
from django.db.models import Q, Sum
from django.utils import timezone
from django.views.decorators.cache import never_cache
from rest_framework.authentication import SessionAuthentication
from rest_framework.decorators import api_view
from rest_framework.permissions import BasePermission
from rest_framework.response import Response

from .models import BoundaryRecord, BorrowRequest, Driver, DriverAccount, Jeepney, Route
from .serializers import BorrowRequestSerializer, DriverSerializer, RouteSerializer

INVITE_SALT = "tracking.driver-registration"


def available_units(day):
    booked = BorrowRequest.objects.filter(date=day, status=BorrowRequest.Status.APPROVED)
    return Jeepney.objects.filter(archived=False, status="active").exclude(pk__in=booked.values("jeepney_id"))


@never_cache
@api_view(["GET"])
def map_catalog(request):
    if not is_driver(request.user) or request.user.driveraccount.driver.archived:
        return Response({"detail": "Active driver account required."}, status=403)
    driver = request.user.driveraccount.driver
    borrowed = driver.borrowrequest_set.filter(date=timezone.localdate(), status=BorrowRequest.Status.APPROVED)
    tracked = set(borrowed.values_list("jeepney_id", flat=True))
    tracked.add(driver.jeepney_id)
    units = Jeepney.objects.filter(Q(status="active") | Q(pk__in=tracked), archived=False).order_by("unit_no")
    return Response({
        "units": [{**unit, "trackable": unit["id"] in tracked} for unit in units.values("id", "unit_no", "route")],
        "routes": RouteSerializer(Route.objects.filter(pk__in=units.values("route_id")), many=True).data,
    })


def is_driver(user):
    return user.is_authenticated and hasattr(user, "driveraccount")


class OperatorOnly(BasePermission):
    def has_permission(self, request, view):
        return request.user.is_authenticated and not is_driver(request.user)


@never_cache
@api_view(["POST"])
def register(request):
    SessionAuthentication().enforce_csrf(request)
    if request.user.is_authenticated:
        return Response({"detail": "Sign out before registering."}, status=403)
    credentials = UserCreationForm(data=request.data)
    existing = None
    if invitation := request.data.get("invitation"):
        try:
            driver_id = signing.loads(invitation, salt=INVITE_SALT, max_age=86400)
            existing = Driver.objects.get(pk=driver_id, archived=False, driveraccount__isnull=True)
        except (signing.BadSignature, Driver.DoesNotExist, TypeError):
            return Response({"detail": "This invitation is invalid, expired, or already used."}, status=400)
        if request.data.get("license", "").strip() != existing.license:
            return Response({"license": "Enter the license number on your existing profile."}, status=400)
    profile = DriverSerializer(instance=existing, data={key: request.data[key] for key in (
        "name", "contact", "address", "license", "license_expiry", "photo", "license_photo", "national_id_photo"
    ) if key in request.data})
    valid_account = credentials.is_valid()
    if not profile.is_valid() or not valid_account:
        errors = {**credentials.errors, **profile.errors}
        return Response(errors, status=400)
    try:
        with transaction.atomic():
            if existing:
                profile.instance = Driver.objects.select_for_update().get(pk=existing.pk)
                if profile.instance.archived or DriverAccount.objects.filter(driver=existing).exists():
                    return Response({"detail": "This invitation is no longer available."}, status=409)
            user = credentials.save()
            driver = profile.save()
            DriverAccount.objects.create(user=user, driver=driver)
    except IntegrityError:
        return Response({"detail": "The username or license is already registered."}, status=409)
    login(request, user)
    return Response({"username": user.get_username(), "role": "driver"}, status=201)


@never_cache
@api_view(["GET", "POST"])
def portal(request):
    if not is_driver(request.user):
        return Response({"detail": "Sign in with a driver account."}, status=403)
    driver = request.user.driveraccount.driver
    if driver.archived:
        return Response({"detail": "This driver profile has been archived. Contact your operator."}, status=403)
    if request.method == "POST":
        data = {key: request.data.get(key) for key in ("jeepney", "date", "reason")}
        serializer = BorrowRequestSerializer(data={**data, "driver": driver.pk})
        serializer.is_valid(raise_exception=True)
        if serializer.validated_data["jeepney"].status != "active":
            return Response({"detail": "Choose an active jeepney."}, status=400)
        if serializer.validated_data["date"] < timezone.localdate():
            return Response({"detail": "Choose today or a future date."}, status=400)
        if not available_units(serializer.validated_data["date"]).filter(pk=serializer.validated_data["jeepney"].pk).exists():
            return Response({"detail": "This jeepney is already booked for that date."}, status=409)
        serializer.save()
        return Response(serializer.data, status=201)
    unpaid = BoundaryRecord.objects.filter(driver=driver, paid_at__isnull=True)
    try:
        day = date.fromisoformat(request.query_params["date"]) if "date" in request.query_params else timezone.localdate()
    except ValueError:
        return Response({"detail": "Choose a valid borrow date."}, status=400)
    requests = BorrowRequest.objects.filter(driver=driver).select_related("jeepney", "driver").order_by("-date", "-id")
    return Response({
        "name": driver.name,
        "balance": str(unpaid.aggregate(total=Sum("amount"))["total"] or 0),
        "unpaid": list(unpaid.order_by("-date", "-id").values("id", "date", "amount", "jeepney__unit_no")),
        "requests": BorrowRequestSerializer(requests, many=True).data,
        "date": day.isoformat(),
        "units": list(available_units(day).order_by("unit_no").values("id", "unit_no", "plate_no", "daily_boundary")),
    })
