
import json
import math
import secrets

from django.conf import settings
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_GET, require_POST

from .models import BorrowRequest, Jeepney, GPSLog
from .driver_portal import is_driver, trackable_bookings

@require_GET
@never_cache
def latest_location(request):
    if not request.user.is_authenticated:
        return JsonResponse({"error": "Sign in to continue."}, status=401)
    if is_driver(request.user):
        return JsonResponse({"error": "Operator access required."}, status=403)
    logs = GPSLog.objects.select_related("jeepney").filter(jeepney__archived=False)
    unit_id = request.GET.get("jeepney_id")
    if unit_id is not None:
        try:
            unit_id = parse_jeepney_id(unit_id)
        except (TypeError, ValueError):
            return JsonResponse({"error": "Invalid jeepney ID"}, status=400)
        logs = logs.filter(jeepney_id=unit_id)
    return location_response(logs)


@require_GET
@never_cache
def driver_location(request):
    if not is_driver(request.user) or request.user.driveraccount.driver.archived:
        return JsonResponse({"error": "Active driver account required."}, status=403)
    driver = request.user.driveraccount.driver
    try:
        unit_id = parse_jeepney_id(request.GET.get("jeepney_id"))
    except (TypeError, ValueError):
        return JsonResponse({"error": "Choose a jeepney."}, status=400)
    logs = GPSLog.objects.select_related("jeepney").filter(jeepney_id=unit_id, jeepney__archived=False)
    if unit_id != driver.jeepney_id:
        booking = trackable_bookings(driver).filter(jeepney_id=unit_id).order_by("date").first()
        if not booking:
            return JsonResponse({"error": "GPS is available for assigned or approved jeepneys."}, status=403)
        logs = logs.filter(recorded_at__date__gte=booking.date)
    return location_response(logs)


def location_response(logs):
    gps = logs.order_by(
        "-recorded_at", "-id"
    ).first()

    if gps is None:
        return JsonResponse({
            "message": "No GPS data available"
        })

    shift = BorrowRequest.objects.filter(jeepney=gps.jeepney, started_at__isnull=False,
                                         returned_at__isnull=True).select_related("jeepney__route").first()
    return JsonResponse({
        "leg": shift.route_leg() if shift else None,
        "jeepney": gps.jeepney.unit_no,
        "latitude": float(gps.latitude),
        "longitude": float(gps.longitude),
        "speed": gps.speed,
        "recorded_at": gps.recorded_at.isoformat()
    })


def parse_jeepney_id(value):
    if type(value) not in (int, str):
        raise ValueError
    identifier = int(value)
    if not 1 <= identifier <= 2**63 - 1:
        raise ValueError
    return identifier


# POST: Receive coordinates from ESP32/Postman
@csrf_exempt
@require_POST
def receive_location(request):

    # 1. Verify tracker token
    expected_token = settings.TRACKER_API_TOKEN
    provided_token = request.headers.get(
        "X-Tracker-Token", ""
    )

    if (
        not expected_token
        or not secrets.compare_digest(
            expected_token.encode(),
            provided_token.encode()
        )
    ):
        return JsonResponse(
            {"error": "Unauthorized tracker"},
            status=401
        )

    # 2. Read JSON request
    try:
        data = json.loads(request.body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return JsonResponse(
            {"error": "Invalid JSON format"},
            status=400
        )

    if not isinstance(data, dict):
        return JsonResponse(
            {"error": "Expected a JSON object"},
            status=400
        )

    # 3. Validate incoming GPS values
    try:
        jeepney_id = parse_jeepney_id(data["jeepney_id"])
        if any(isinstance(data.get(key), bool) for key in ("latitude", "longitude", "speed")):
            raise ValueError
        latitude = float(data["latitude"])
        longitude = float(data["longitude"])
        speed = float(data.get("speed", 0))

        if not all(map(math.isfinite, [
            latitude, longitude, speed
        ])):
            raise ValueError()

        if not (-90 <= latitude <= 90):
            raise ValueError()

        if not (-180 <= longitude <= 180):
            raise ValueError()

        if speed < 0 or speed > 500:
            raise ValueError()

    except (KeyError, ValueError, TypeError, OverflowError):
        return JsonResponse(
            {"error": "Invalid GPS data"},
            status=400
        )

    # 4. Find the registered jeepney
    try:
        jeepney = Jeepney.objects.get(id=jeepney_id, archived=False)
    except Jeepney.DoesNotExist:
        return JsonResponse(
            {"error": "Jeepney not found"},
            status=404
        )

    # 5. Save GPS coordinates
    gps = GPSLog.objects.create(
        jeepney=jeepney,
        latitude=latitude,
        longitude=longitude,
        speed=speed
    )

    # 6. Return confirmation
    return JsonResponse({
        "message": "GPS location saved successfully",
        "gps_id": gps.id,
        "jeepney": jeepney.unit_no,
        "latitude": float(gps.latitude),
        "longitude": float(gps.longitude),
        "speed": gps.speed
    }, status=201)
