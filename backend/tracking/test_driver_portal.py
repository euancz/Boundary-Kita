from io import BytesIO
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from .models import BoundaryRecord, BorrowRequest, Driver, DriverAccount, GPSLog, Jeepney


@override_settings(SUPABASE_URL="")
class DriverPortalTests(TestCase):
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
        self.assertEqual(data["balance"], "0")
        self.assertEqual(data["requests"][0]["status"], "approved")

    def test_existing_profile_requires_operator_invitation(self):
        existing = Driver.objects.create(name="Existing", license="ABCD", license_expiry="2030-01-01")
        operator = APIClient()
        operator.force_login(get_user_model().objects.create_user("operator"))
        token = operator.post(f"/api/drivers/{existing.pk}/invitation/").json()["invitation"]
        client = APIClient()
        self.assertEqual(client.post("/api/driver/register/", self.registration(), format="multipart").status_code, 400)
        data = {**self.registration(), "invitation": token}
        self.assertEqual(client.post("/api/driver/register/", data, format="multipart").status_code, 201)
        self.assertEqual(DriverAccount.objects.get().driver_id, existing.pk)
        self.assertEqual(Driver.objects.count(), 1)
