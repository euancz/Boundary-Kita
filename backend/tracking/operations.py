import json
from collections.abc import Mapping
from datetime import datetime, time, timedelta

from django.contrib.auth import authenticate, login, logout
from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.db.models import Count, F, Q, Exists, OuterRef, Sum
from django.db.models.deletion import ProtectedError
from django.http import Http404, HttpResponse, JsonResponse
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_POST
from rest_framework import mixins, serializers, viewsets
from rest_framework.authentication import SessionAuthentication
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.exceptions import ValidationError
from .driver_portal import OperatorOnly, is_driver
from rest_framework.response import Response

from .models import BoundaryPayment, BoundaryRecord, BorrowRequest, Driver, Jeepney, Route
from . import driver_storage
from .serializers import (
    PaymentInput, BoundaryRecordSerializer, BorrowRequestSerializer, DriverSerializer,
    JeepneySerializer, RouteSerializer,
)


@require_GET
@never_cache
@ensure_csrf_cookie
def session(request):
    if not request.user.is_authenticated:
        return JsonResponse({"username": None})
    return JsonResponse({"username": request.user.get_username(), "role": "driver" if is_driver(request.user) else "operator"})


@require_POST
@never_cache
def sign_in(request):
    try:
        data = json.loads(request.body)
        username, password = data["username"], data["password"]
        if not isinstance(username, str) or not isinstance(password, str):
            raise ValueError
    except (KeyError, ValueError, TypeError):
        return JsonResponse({"error": "Enter your username and password."}, status=400)
    user = authenticate(request, username=username.strip(), password=password)
    if user is None:
        return JsonResponse({"error": "Incorrect username or password."}, status=401)
    login(request, user)
    return JsonResponse({"username": user.get_username(), "role": "driver" if is_driver(user) else "operator"})


@require_POST
@never_cache
def sign_out(request):
    logout(request)
    return JsonResponse({"username": None})


@require_GET
@never_cache
def dashboard(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to continue."}, status=401)
    if is_driver(request.user):
        return JsonResponse({"error": "Operator access required."}, status=403)
    today = timezone.localdate()
    start = timezone.make_aware(datetime.combine(today, time.min))
    end = timezone.make_aware(datetime.combine(today + timedelta(days=1), time.min))
    total = BoundaryPayment.objects.filter(recorded_at__gte=start, recorded_at__lt=end).aggregate(
        total=Sum("amount")
    )["total"]
    unpaid = BoundaryRecord.objects.filter(date=today, paid_at__isnull=True).aggregate(
        count=Count("id"), total=Sum(F("amount") - F("collected")),
    )
    stale_units = list(BorrowRequest.stale_shifts().order_by("jeepney__unit_no").values(
        "jeepney_id", unit_no=F("jeepney__unit_no"),
    ))
    return JsonResponse({
        "jeepneys": Jeepney.objects.filter(archived=False).count(),
        "drivers": Driver.objects.filter(archived=False).count(),
        "pending": BorrowRequest.objects.filter(status=BorrowRequest.Status.PENDING).count(),
        "boundary_today": str(total or 0),
        "stale_shifts": len(stale_units),
        "stale_units": stale_units,
        "unpaid_today": {"count": unpaid["count"], "amount": str(unpaid["total"] or 0)},
    })


@method_decorator(never_cache, name="dispatch")
class OperatorViewSet(viewsets.GenericViewSet):
    authentication_classes = [SessionAuthentication]
    permission_classes = [OperatorOnly]


class OperatorProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = get_user_model()
        fields = ["username", "first_name", "last_name", "email"]
        read_only_fields = ["username"]


@never_cache
@api_view(["GET", "PATCH"])
@permission_classes([OperatorOnly])
def operator_profile(request):
    if request.method == "PATCH":
        serializer = OperatorProfileSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
    return Response(OperatorProfileSerializer(request.user).data)


class FleetViewSet(
    mixins.CreateModelMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin, mixins.DestroyModelMixin, OperatorViewSet,
):
    def perform_destroy(self, instance):
        instance.archived = True
        instance.save(update_fields=["archived"])


class JeepneyViewSet(FleetViewSet):
    queryset = Jeepney.objects.filter(archived=False).select_related("route").order_by("unit_no")
    serializer_class = JeepneySerializer


class DriverViewSet(FleetViewSet):
    queryset = (
        Driver.objects.filter(archived=False).defer("photo", "license_photo", "national_id_photo")
        .select_related("jeepney").order_by("name", "id")
    )
    serializer_class = DriverSerializer

    @action(detail=True, methods=["get"])
    def photo(self, request, pk=None):
        return self.image_response("photo")

    @action(detail=True, methods=["get"], url_path="license-photo")
    def license_photo(self, request, pk=None):
        return self.image_response("license_photo")

    @action(detail=True, methods=["get"], url_path="national-id-photo")
    def national_id_photo(self, request, pk=None):
        return self.image_response("national_id_photo")

    def image_response(self, field):
        return driver_image_response(self.get_object(), field)


def driver_image_response(driver, field):
    if field not in DriverSerializer.image_limits:
        raise Http404
    content_type = getattr(driver, f"{field}_type")
    if not content_type:
        raise Http404
    path = getattr(driver, f"{field}_path")
    content = driver_storage.read_image(path) if path else getattr(driver, field)
    response = HttpResponse(content, content_type=content_type)
    response["Cache-Control"] = "private, no-store"
    return response


@never_cache
@api_view(["GET", "PATCH"])
def own_driver_profile(request, field=None):
    if not is_driver(request.user) or request.user.driveraccount.driver.archived:
        return Response({"detail": "Active driver account required."}, status=403)
    driver = request.user.driveraccount.driver
    if field is not None:
        if request.method != "GET":
            return Response(status=405)
        return driver_image_response(driver, field)
    if request.method == "PATCH":
        allowed = {"name", "address", "contact", "license", "license_expiry", *DriverSerializer.image_limits}
        serializer = DriverSerializer(driver, data={k: request.data[k] for k in allowed if k in request.data}, partial=True)
        serializer.is_valid(raise_exception=True)
        driver = serializer.save()
    data = DriverSerializer(driver).data
    for image in DriverSerializer.image_limits:
        if data[f"{image}_url"]:
            data[f"{image}_url"] = f"/api/driver/profile/images/{image}/"
    return Response(data)


class RouteViewSet(
    mixins.CreateModelMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin, mixins.DestroyModelMixin, OperatorViewSet,
):
    queryset = Route.objects.order_by("name")
    serializer_class = RouteSerializer

    def perform_destroy(self, instance):
        try:
            instance.delete()
        except ProtectedError as exc:
            raise ValidationError("This route is assigned to a jeepney.") from exc


class BoundaryViewSet(mixins.CreateModelMixin, mixins.ListModelMixin, OperatorViewSet):
    queryset = BoundaryRecord.objects.select_related("driver", "jeepney").order_by("-date", "-id")
    serializer_class = BoundaryRecordSerializer

    def get_queryset(self):
        return self.queryset.prefetch_related("payments") if self.action == "list" else self.queryset

    def perform_create(self, serializer):
        paid = serializer.validated_data.pop("paid")
        try:
            with transaction.atomic():
                record = serializer.save()
                if paid:
                    self.apply_payment(record, record.amount)
        except IntegrityError as exc:
            if self.queryset.filter(
                jeepney=serializer.validated_data["jeepney"], date=serializer.validated_data["date"]
            ).exists():
                raise ValidationError("A boundary already exists for this jeepney and date.") from exc
            raise

    def apply_payment(self, record, amount, **details):
        payment = record.payments.create(amount=amount, operator=self.request.user, **details)
        record.collected += amount
        record.paid_at = payment.recorded_at if record.collected == record.amount else None
        record.save(update_fields=["collected", "paid_at"])

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def pay(self, request, pk=None):
        record = self.get_queryset().select_for_update(of=("self",)).get(pk=self.get_object().pk)
        if request.data:
            entry = PaymentInput(data=request.data)
            entry.is_valid(raise_exception=True)
            values = entry.validated_data
            prior = BoundaryPayment.objects.filter(token=values["token"]).first()
            if prior:
                if (prior.record_id, prior.amount, prior.reason) != (record.pk, values["amount"], values.get("reason", "")):
                    raise ValidationError("This payment reference has already been used.")
            else:
                amount = values["amount"]
                if amount == 0 or not 0 <= record.collected + amount <= record.amount:
                    raise ValidationError("The payment must leave the collected total between zero and the boundary.")
                if amount < 0 and not values.get("reason"):
                    raise ValidationError("Enter a reason for the correction.")
                self.apply_payment(record, **values)
        elif record.collected < record.amount:
            self.apply_payment(record, record.amount - record.collected)
        record = self.get_queryset().get(pk=record.pk)
        return Response(self.get_serializer(record).data)

    @action(detail=False, methods=["get"])
    def closeout(self, request):
        try:
            day = datetime.strptime(request.query_params.get("date", ""), "%Y-%m-%d").date()
        except ValueError:
            raise ValidationError("Select a valid closeout date.")
        if day > timezone.localdate():
            raise ValidationError("Select today or an earlier closeout date.")
        end = timezone.make_aware(datetime.combine(day + timedelta(days=1), time.min))
        shifts = BorrowRequest.objects.filter(status="approved").filter(
            Q(date=day) | Q(date__lt=day, started_at__lt=end) &
            (Q(returned_at__isnull=True) | Q(returned_at__date__gte=day))
        ).select_related("driver", "jeepney")
        rows = {}
        for shift in shifts:
            returned = shift.returned_at if shift.returned_at and shift.returned_at < end else None
            state = "Returned" if returned else "On road" if shift.started_at and shift.started_at < end else "Reserved"
            rows[(shift.jeepney_id, shift.date)] = dict(unit=shift.jeepney.unit_no, driver=shift.driver.name,
                booking=shift.date, state=state, returned=returned, due=0, collected=0)
        matching_shift = shifts.filter(jeepney_id=OuterRef("jeepney_id"), date=OuterRef("date"))
        records = self.queryset.filter(Q(date=day) | Exists(matching_shift)).only(
            "date", "amount", "driver__name", "jeepney__unit_no"
        ).annotate(as_of=Sum("payments__amount", filter=Q(payments__recorded_at__lt=end)))
        for record in records:
            key = (record.jeepney_id, record.date)
            row = rows.setdefault(key, dict(unit=record.jeepney.unit_no, driver=record.driver.name,
                booking=record.date, state="Boundary only", returned=None))
            row.update(due=record.amount, collected=record.as_of or 0)
        return Response({"date": day, "rows": sorted(rows.values(), key=lambda row: (row["unit"], row["booking"]))})


class BorrowRequestViewSet(mixins.CreateModelMixin, mixins.ListModelMixin, OperatorViewSet):
    queryset = BorrowRequest.objects.select_related("driver", "jeepney").order_by("-date", "-id")
    serializer_class = BorrowRequestSerializer

    def get_queryset(self):
        if self.action == "list":
            return self.queryset.annotate(stale_gps=Exists(BorrowRequest.stale_shifts().filter(pk=OuterRef("pk"))))
        return super().get_queryset()

    @action(detail=True, methods=["post"])
    @transaction.atomic
    def decision(self, request, pk=None):
        borrow_request = self.get_object()
        status = request.data.get("status") if isinstance(request.data, Mapping) else None
        if status not in (BorrowRequest.Status.APPROVED, BorrowRequest.Status.DECLINED):
            raise ValidationError("Choose Approved or Declined.")
        if status == BorrowRequest.Status.APPROVED:
            unit = Jeepney.objects.select_for_update().get(pk=borrow_request.jeepney_id)
            borrow_request.refresh_from_db()
            if borrow_request.status == status:
                return Response(self.get_serializer(borrow_request).data)
            if unit.archived or unit.status != "active":
                raise ValidationError("This jeepney is unavailable for booking.")
            if borrow_request.date == timezone.localdate() and self.queryset.filter(
                jeepney=unit, started_at__isnull=False, returned_at__isnull=True,
            ).exists():
                return Response({"detail": "This jeepney still has an open shift."}, status=409)
            if unit.daily_boundary is None:
                raise ValidationError("Set this jeepney’s daily boundary in Jeepney Units before approving.")
            if self.queryset.filter(jeepney_id=borrow_request.jeepney_id, date=borrow_request.date,
                                    status=status).exclude(pk=borrow_request.pk).exists():
                return Response({"detail": "This jeepney is already booked for that date."}, status=409)
        updated = self.get_queryset().filter(
            pk=borrow_request.pk, status=BorrowRequest.Status.PENDING
        ).update(status=status)
        borrow_request.refresh_from_db()
        if not updated and borrow_request.status != status:
            return Response({"detail": "This request has already been decided."}, status=409)
        if updated and status == BorrowRequest.Status.APPROVED and unit.daily_boundary > 0:
            record, _ = BoundaryRecord.objects.get_or_create(
                jeepney=unit, date=borrow_request.date,
                defaults={"driver_id": borrow_request.driver_id, "amount": unit.daily_boundary},
            )
            if record.driver_id != borrow_request.driver_id or record.amount != unit.daily_boundary:
                raise ValidationError("A different boundary is already recorded for this jeepney and date.")
        return Response(self.get_serializer(borrow_request).data)
