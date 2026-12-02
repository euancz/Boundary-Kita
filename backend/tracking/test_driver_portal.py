from datetime import timedelta
from io import BytesIO
from decimal import Decimal

from django.core import signing
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from .models import BoundaryRecord, BorrowRequest, Driver, DriverAccount, GPSLog, Jeepney, Route


@override_settings(SUPABASE_URL="")
class DriverPortalTests(TestCase):
    def test_self_service_profiles_are_scoped_to_the_signed_in_account(self):
        client = APIClient()
        for path in ["driver/profile/", "operator/profile/", "driver/profile/images/license_photo/",
                     "driver/map/", "driver/portal/", "dashboard/", "tracking/latest/"]:
            self.assertEqual(client.get("/api/" + path).status_code, 401, path)
        self.assertEqual(client.post("/api/driver/register/", self.registration(), format="multipart").status_code, 201)
        driver = DriverAccount.objects.get().driver
        url = "/api/driver/profile/"
        unit = Jeepney.objects.create(unit_no="02", plate_no="ABC")
        changed = client.patch(url, {"contact": "12345", "jeepney": unit.pk}, format="json")
        self.assertEqual(changed.status_code, 200)
        driver.refresh_from_db()
        self.assertEqual(driver.contact, "12345")
        self.assertIsNone(driver.jeepney_id)
        self.assertEqual(client.get(changed.json()["license_photo_url"]).status_code, 200)
        self.assertEqual(client.get("/api/operator/profile/").status_code, 403)
        operator = get_user_model().objects.create_user("operator")
        client.force_login(operator)
        self.assertEqual(client.get(url).status_code, 403)
        response = client.patch("/api/operator/profile/", {"first_name": "Alex", "is_superuser": True}, format="json")
        self.assertEqual(response.status_code, 200)
        operator.refresh_from_db()
        self.assertEqual(operator.first_name, "Alex")
        self.assertFalse(operator.is_superuser)

    def registration(self):
        def photo():
            data = BytesIO()
            Image.new("RGB", (4, 4)).save(data, format="PNG")
            return SimpleUploadedFile("document.png", data.getvalue(), content_type="image/png")

        return {
            "username": "newdriver", "password1": "My-strong-phrase-527", "password2": "My-strong-phrase-527",
            "name": "New Driver", "address": "Station", "contact": "0999", "license": "ABCD",
            "license_expiry": "2030-01-01", "license_photo": photo(), "national_id_photo": photo(),
        }

    def test_registration_borrow_decision_and_personal_balance(self):
        client = APIClient(enforce_csrf_checks=True)
        self.assertEqual(client.post("/api/driver/register/", self.registration()).status_code, 403)
        client.get("/api/session/")
        url = "/api/driver/register/"
        response = client.post(url, self.registration(), format="multipart", HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value)
        self.assertEqual(response.status_code, 201, response.content)
        driver = DriverAccount.objects.get().driver
        self.assertEqual(client.get("/api/session/").json()["role"], "driver")
        for endpoint in ["dashboard/", "drivers/", "jeepneys/", "requests/", "boundaries/", "routes/",
                         "tracking/latest/", f"drivers/{driver.pk}/national-id-photo/"]:
            self.assertEqual(client.get("/api/" + endpoint).status_code, 403, endpoint)
        other = Driver.objects.create(name="Other", license="XYZ", license_expiry="2030-01-01")
        unit = Jeepney.objects.create(unit_no="01", plate_no="XYZ", daily_boundary="240.50")
        second = Jeepney.objects.create(unit_no="02", plate_no="ABC")
        BoundaryRecord.objects.create(driver=driver, jeepney=unit, amount="240.50")
        BoundaryRecord.objects.create(driver=other, jeepney=second, amount="600")
        url = "/api/driver/portal/"
        data = client.get(url).json()
        self.assertEqual(Decimal(data["balance"]), Decimal("240.50"))
        self.assertEqual(len(data["unpaid"]), 1)
        result = client.post(url, {"jeepney": unit.pk, "driver": other.pk, "status": "approved",
                                   "date": timezone.localdate(), "reason": "Morning shift"},
                             format="json", HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value)
        self.assertEqual(result.status_code, 201, result.content)
        borrow = BorrowRequest.objects.get()
        self.assertEqual((borrow.driver_id, borrow.status), (driver.pk, "pending"))
        operator = APIClient()
        operator.force_login(get_user_model().objects.create_user("operator"))
        gps_url = f"/api/driver/location/?jeepney_id={unit.pk}"
        self.assertEqual(client.get(gps_url).status_code, 403)
        self.assertTrue(client.get("/api/driver/map/").json()["units"])
        operator.post(f"/api/requests/{borrow.pk}/decision/", {"status": "approved"}, format="json")
        GPSLog.objects.create(jeepney=unit, latitude=15, longitude=120, speed=0)
        self.assertEqual(client.get(gps_url).json()["jeepney"], unit.unit_no)
        self.assertEqual(client.get(f"/api/driver/location/?jeepney_id={second.pk}").status_code, 403)
        self.assertNotIn(unit.pk, [item["id"] for item in client.get(url).json()["units"]])
        operator.post(f"/api/boundaries/{data['unpaid'][0]['id']}/pay/")
        data = client.get(url).json()
        self.assertEqual(len(data["payments"]), 1)
        self.assertEqual(data["payments"][0]["jeepney__unit_no"], unit.unit_no)
        self.assertTrue(data["payments"][0]["paid_at"])
        self.assertEqual(data["balance"], "0")
        self.assertEqual(data["requests"][0]["status"], "approved")

    def test_shift_checkout_stale_tracking_and_late_return(self):
        driver = Driver.objects.create(name="Driver", license="MNL", license_expiry="2030-01-01")
        user = get_user_model().objects.create_user("driver")
        DriverAccount.objects.create(user=user, driver=driver)
        unit = Jeepney.objects.create(unit_no="01", plate_no="ABC")
        booking = BorrowRequest.objects.create(driver=driver, jeepney=unit, status="approved")
        operator = APIClient()
        operator.force_login(get_user_model().objects.create_user("operator"))
        client = APIClient()
        client.force_login(user)
        url = f"/api/driver/shifts/{booking.pk}/"
        def shift(action):
            return client.post(url, {"action": action}, format="json")
        self.assertEqual(shift("return").status_code, 409)
        started = shift("start").json()
        self.assertEqual(started["shift_state"], "on road")
        self.assertEqual(shift("start").json()["started_at"], started["started_at"])
        booking.date = timezone.localdate() - timedelta(days=1)
        booking.started_at = timezone.now() - timedelta(hours=12)
        booking.save(update_fields=["date", "started_at"])
        self.assertEqual(operator.get("/api/dashboard/").json()["stale_shifts"], 1)
        request = operator.get("/api/requests/").json()[0]
        self.assertEqual(request["shift_state"], "overdue")
        self.assertTrue(request["stale_gps"])
        self.assertFalse(client.get("/api/driver/portal/").json()["units"])
        GPSLog.objects.create(jeepney=unit, latitude=15, longitude=120)
        gps_url = f"/api/driver/location/?jeepney_id={unit.pk}"
        self.assertEqual(client.get(gps_url).json()["jeepney"], unit.unit_no)
        self.assertEqual(operator.get("/api/dashboard/").json()["stale_shifts"], 0)
        returned = shift("return").json()
        self.assertEqual(returned["shift_state"], "returned")
        self.assertEqual(shift("return").json()["returned_at"], returned["returned_at"])
        self.assertEqual(shift("start").status_code, 409)
        self.assertEqual(client.get(gps_url).status_code, 403)
        self.assertEqual(client.get("/api/driver/portal/").json()["units"][0]["id"], unit.pk)

    def test_driver_shift_card_tracks_departure_from_each_terminal(self):
        driver = Driver.objects.create(name="Driver", license="ABC", license_expiry="2030-01-01")
        user = get_user_model().objects.create_user("driver")
        DriverAccount.objects.create(user=user, driver=driver)
        route = Route.objects.create(name="Xevera to Astro", distance=10, fare=20,
            start_latitude=15.22, start_longitude=120.57, end_latitude=15.17, end_longitude=120.59)
        unit = Jeepney.objects.create(unit_no="01", route=route)
        BorrowRequest.objects.create(driver=driver, jeepney=unit, status="approved", started_at=timezone.now())
        BoundaryRecord.objects.create(driver=driver, jeepney=unit, amount=500)
        client = APIClient()
        client.force_login(user)
        for lat, lon, leg in [(15.22, 120.57, None), (15.21, 120.58, "outbound"),
                              (15.17, 120.59, "outbound"), (15.18, 120.58, "return"), (15.22, 120.57, "return")]:
            GPSLog.objects.create(jeepney=unit, latitude=lat, longitude=lon)
            card = client.get("/api/driver/portal/").json()["active_shift"]
            self.assertEqual(card["leg"], leg)
            self.assertEqual(Decimal(card["boundary"]), 500)
            self.assertEqual(client.get(f"/api/driver/location/?jeepney_id={unit.pk}").json()["leg"], leg)

    def test_previously_issued_invitation_still_works(self):
        existing = Driver.objects.create(name="Existing", license="ABCD", license_expiry="2030-01-01")
        operator = APIClient()
        operator.force_login(get_user_model().objects.create_user("operator"))
        self.assertEqual(operator.post(f"/api/drivers/{existing.pk}/invitation/").status_code, 404)
        token = signing.dumps(existing.pk, salt="tracking.driver-registration")
        client = APIClient()
        self.assertEqual(client.post("/api/driver/register/", self.registration(), format="multipart").status_code, 400)
        data = {**self.registration(), "invitation": token}
        self.assertEqual(client.post("/api/driver/register/", data, format="multipart").status_code, 201)
        self.assertEqual(DriverAccount.objects.get().driver_id, existing.pk)
        self.assertEqual(Driver.objects.count(), 1)
