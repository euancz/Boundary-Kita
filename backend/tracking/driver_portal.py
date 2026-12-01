from datetime import date

from django.contrib.auth import login
from django.core import signing
from django.contrib.auth.forms import UserCreationForm
from django.db import IntegrityError, transaction
from django.db.models import F, Q, Sum
from django.utils import timezone
from django.views.decorators.cache import never_cache
from rest_framework.authentication import SessionAuthentication
from rest_framework.decorators import api_view
from rest_framework.permissions import BasePermission
from rest_framework.response import Response

from .models import BoundaryPayment, BoundaryRecord, BorrowRequest, Driver, DriverAccount, Jeepney, Route
from .serializers import BorrowRequestSerializer, DriverSerializer, RouteSerializer

INVITE_SALT = "tracking.driver-registration"


def available_units(day):
    conflicts = Q(date=day)
    if day == timezone.localdate():
        conflicts |= Q(started_at__isnull=False, returned_at__isnull=True)
    booked = BorrowRequest.objects.filter(conflicts, status=BorrowRequest.Status.APPROVED)
    return Jeepney.objects.filter(archived=False, status="active").exclude(pk__in=booked.values("jeepney_id"))


@never_cache
@api_view(["GET"])
def map_catalog(request):
    if not is_driver(request.user) or request.user.driveraccount.driver.archived:
        return Response({"detail": "Active driver account required."}, status=403)
    driver = request.user.driveraccount.driver
    borrowed = trackable_bookings(driver)
    tracked = set(borrowed.values_list("jeepney_id", flat=True))
    tracked.add(driver.jeepney_id)
    units = Jeepney.objects.filter(Q(status="active") | Q(pk__in=tracked), archived=False).order_by("unit_no")
    return Response({
        "units": [{**unit, "trackable": unit["id"] in tracked} for unit in units.values("id", "unit_no", "route")],
        "routes": RouteSerializer(Route.objects.filter(pk__in=units.values("route_id")), many=True).data,
    })


def trackable_bookings(driver):
    return driver.borrowrequest_set.filter(
        Q(date=timezone.localdate()) | Q(started_at__isnull=False),
        status=BorrowRequest.Status.APPROVED, returned_at__isnull=True,
    )


@never_cache
@api_view(["POST"])
@transaction.atomic
def shift(request, pk):
    if not is_driver(request.user) or request.user.driveraccount.driver.archived:
        return Response({"detail": "Active driver account required."}, status=403)
    driver = Driver.objects.select_for_update().get(pk=request.user.driveraccount.driver_id)
    booking = driver.borrowrequest_set.select_for_update().filter(pk=pk, status=BorrowRequest.Status.APPROVED).first()
    if not booking:
        return Response({"detail": "Approved booking not found."}, status=404)
    unit = Jeepney.objects.select_for_update().get(pk=booking.jeepney_id)
    action = request.data.get("action")
    if action == "start":
        if booking.returned_at:
            return Response({"detail": "This jeepney was already returned."}, status=409)
        if not booking.started_at:
            if booking.date != timezone.localdate() or unit.archived or unit.status != "active":
                return Response({"detail": "Check out an active jeepney on its booking date."}, status=409)
            if BorrowRequest.objects.filter(Q(driver=driver) | Q(jeepney=unit),
                                            started_at__isnull=False, returned_at__isnull=True).exists():
                return Response({"detail": "Return the jeepney on the open shift first."}, status=409)
            booking.started_at = timezone.now()
            booking.save(update_fields=["started_at"])
    elif action == "return":
        if not booking.started_at:
            return Response({"detail": "Check out this jeepney first."}, status=409)
        if not booking.returned_at:
            booking.returned_at = timezone.now()
            booking.save(update_fields=["returned_at"])
    else:
        return Response({"detail": "Choose start or return."}, status=400)
    return Response(BorrowRequestSerializer(booking).data)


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
    active = requests.filter(started_at__isnull=False, returned_at__isnull=True).select_related("jeepney__route").first()
    current_shift = None
    if active:
        current_shift = BorrowRequestSerializer(active).data
        charge = BoundaryRecord.objects.filter(jeepney=active.jeepney, date=active.date, driver=driver).first()
        current_shift.update(boundary=charge.amount if charge else 0,
                             route=active.jeepney.route.name if active.jeepney.route else None,
                             leg=active.route_leg())
    return Response({
        "active_shift": current_shift,
        "name": driver.name,
        "balance": str(unpaid.aggregate(total=Sum(F("amount") - F("collected")))["total"] or 0),
        "unpaid": list(unpaid.order_by("-date", "-id").values("id", "date", "amount", "collected", "jeepney__unit_no")),
        "payments": list(BoundaryPayment.objects.filter(record__driver=driver).values("id", "amount", "reason",
            date=F("record__date"), paid_at=F("recorded_at"), jeepney__unit_no=F("record__jeepney__unit_no"))),
        "requests": BorrowRequestSerializer(requests, many=True).data,
        "date": day.isoformat(),
        "units": list(available_units(day).order_by("unit_no").values("id", "unit_no", "plate_no", "daily_boundary")),
    })
