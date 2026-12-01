from decimal import Decimal
from datetime import timedelta
from uuid import uuid4
from io import BytesIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import Client, TestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from .models import BoundaryRecord, BorrowRequest, Driver, Jeepney
from . import driver_storage


class OperationsTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user(username="operator", password="test-operator-password")
        cls.unit = Jeepney.objects.create(unit_no="001", plate_no="ABC 1234")
        cls.driver = Driver.objects.create(
            name="Test Driver", address="Station", contact="09123456789",
            license="LICENSE-1", license_expiry="2030-06-01", jeepney=cls.unit,
        )

    def test_session_login_requires_csrf_and_protects_operator_data(self):
        client = Client(enforce_csrf_checks=True)
        credentials = {"username": "operator", "password": "test-operator-password"}
        self.assertEqual(client.get("/api/drivers/").status_code, 403)
        self.assertEqual(client.post("/api/session/login/", credentials, content_type="application/json").status_code, 403)
        client.get("/api/session/")
        token = client.cookies["csrftoken"].value
        response = client.post(
            "/api/session/login/", credentials, content_type="application/json", headers={"x-csrftoken": token},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(client.get("/api/drivers/").json()[0]["id"], self.driver.id)

    @override_settings(SUPABASE_URL="https://storage.example")
    def test_driver_documents_are_required_and_can_be_viewed_and_replaced(self):
        objects = {}

        def put(field, content, content_type):
            path = f"{field}/{len(objects)}"
            objects[path] = content
            return path

        self.enterContext(patch.object(driver_storage, "put_image", side_effect=put))
        self.enterContext(patch.object(driver_storage, "read_image", side_effect=objects.__getitem__))
        self.enterContext(patch.object(driver_storage, "check_bucket"))
        def upload(color):
            data = BytesIO()
            Image.new("RGB", (20, 12), color).save(data, format="PNG")
            return SimpleUploadedFile("document.png", data.getvalue(), content_type="image/png")

        client = APIClient()
        client.force_login(self.user)
        data = {
            "name": "New Driver", "address": "Station", "contact": "09123456789",
            "license": "LICENSE-2", "license_expiry": "2030-06-01",
        }
        missing = client.post("/api/drivers/", data, format="multipart")
        self.assertEqual(missing.status_code, 400)
        self.assertEqual(set(missing.json()), {"license_photo", "national_id_photo"})

        legacy_url = f"/api/drivers/{self.driver.id}/"
        self.assertIsNone(client.get(legacy_url).json()["license_photo_url"])
        legacy_edit = client.patch(legacy_url, {"name": "Updated"})
        self.assertEqual(legacy_edit.status_code, 400)
        self.assertEqual(set(legacy_edit.json()), {"license_photo", "national_id_photo"})
        updated = client.patch(legacy_url, {
            "license_photo": upload("red"), "national_id_photo": upload("blue"),
        }, format="multipart")
        self.assertEqual(updated.status_code, 200)

        created = client.post("/api/drivers/", {
            **data, "license_photo": upload("red"), "national_id_photo": upload("blue"),
        }, format="multipart")
        self.assertEqual(created.status_code, 201)
        driver = created.json()
        stored = Driver.objects.get(pk=driver["id"])
        self.assertIsNone(stored.license_photo)
        self.assertIn(stored.license_photo_path, objects)
        detail_url = f"/api/drivers/{driver['id']}/"
        license_url = driver["license_photo_url"]
        id_url = driver["national_id_photo_url"]
        for url in (license_url, id_url):
            self.assertEqual(Client().get(url).status_code, 403)
            image = client.get(url)
            self.assertEqual(image.status_code, 200)
            self.assertEqual(image["Content-Type"], "image/jpeg")
            self.assertIn("no-store", image["Cache-Control"])

        original_license = client.get(license_url).content
        original_id = client.get(id_url).content
        self.assertEqual(client.patch(detail_url, {"contact": "1234"}).status_code, 200)
        replacement = client.patch(detail_url, {"license_photo": upload("green")}, format="multipart")
        self.assertEqual(replacement.status_code, 200)
        self.assertNotEqual(client.get(license_url).content, original_license)
        self.assertEqual(client.get(id_url).content, original_id)

    def test_backfill_keeps_original_until_verified_and_skips_completed_rows(self):
        from django.core.management import CommandError
        Driver.objects.filter(pk=self.driver.pk).update(photo=b"original", photo_type="image/jpeg")
        self.enterContext(patch.object(driver_storage, "check_bucket"))
        put = self.enterContext(patch.object(driver_storage, "put_image", return_value="photo/example.jpg"))
        read = self.enterContext(patch.object(driver_storage, "read_image", return_value=b"truncated"))
        discard = self.enterContext(patch.object(driver_storage, "discard_images"))
        with self.assertRaises(CommandError):
            call_command("migrate_driver_images")
        discard.assert_called_once_with(["photo/example.jpg"])
        self.driver.refresh_from_db()
        self.assertEqual(self.driver.photo, b"original")
        read.return_value = b"original"
        call_command("migrate_driver_images")
        call_command("migrate_driver_images")
        self.driver.refresh_from_db()
        self.assertIsNone(self.driver.photo)
        self.assertEqual(self.driver.photo_path, "photo/example.jpg")
        self.assertEqual(put.call_count, 2)

    def test_installments_corrections_and_historical_closeout(self):
        self.client.force_login(self.user)
        day = timezone.localdate() - timedelta(days=1)
        record = BoundaryRecord.objects.create(driver=self.driver, jeepney=self.unit, date=day, amount=500)
        url = f"/api/boundaries/{record.pk}/pay/"
        partial = {"amount": "300", "token": str(uuid4())}
        def post(body):
            return self.client.post(url, body, content_type="application/json")
        self.assertEqual(post(partial).status_code, 200)
        self.assertEqual(post(partial).json()["collected"], "300.00")
        self.assertEqual(post({"amount": 201, "token": str(uuid4())}).status_code, 400)
        self.assertEqual(post({"amount": -50, "token": str(uuid4())}).status_code, 400)
        corrected = post({"amount": -50, "token": str(uuid4()), "reason": "Receipt counted twice"}).json()
        self.assertEqual(corrected["collected"], "250.00")
        self.assertEqual(len(corrected["payments"]), 2)
        self.assertIsNone(corrected["paid_at"])
        row = self.client.get(f"/api/boundaries/closeout/?date={day}").json()["rows"][0]
        self.assertEqual(Decimal(row["due"]), 500)
        self.assertEqual(Decimal(row["collected"]), 0)
        self.assertEqual(Decimal(self.client.get("/api/dashboard/").json()["boundary_today"]), 250)
        self.assertEqual(self.client.post(url).json()["collected"], "500.00")

    def test_maintenance_hold_blocks_approval_until_released(self):
        self.client.force_login(self.user)
        booking = BorrowRequest.objects.create(driver=self.driver, jeepney=self.unit)
        url = f"/api/requests/{booking.pk}/decision/"
        self.unit.status = "maintenance"
        self.unit.daily_boundary = 500
        self.unit.save()
        self.assertEqual(self.client.post(url, {"status": "approved"}).status_code, 400)
        self.client.patch(f"/api/jeepneys/{self.unit.pk}/", {"status": "active"}, content_type="application/json")
        self.assertEqual(self.client.post(url, {"status": "approved"}).status_code, 200)

    def test_boundary_cannot_be_duplicated_and_payment_is_idempotent(self):
        self.client.force_login(self.user)
        data = {
            "jeepney": self.unit.id, "driver": self.driver.id,
            "date": timezone.localdate().isoformat(), "amount": "750.50",
        }
        created = self.client.post("/api/boundaries/", data, content_type="application/json")
        self.assertEqual(created.status_code, 201)
        unpaid = self.client.get("/api/dashboard/").json()["unpaid_today"]
        self.assertEqual(unpaid["count"], 1)
        self.assertEqual(Decimal(unpaid["amount"]), Decimal("750.50"))
        self.assertEqual(self.client.post("/api/boundaries/", data, content_type="application/json").status_code, 400)
        payment_url = f"/api/boundaries/{created.json()['id']}/pay/"
        first = self.client.post(payment_url).json()
        self.assertIsNotNone(first["paid_at"])
        self.assertEqual(self.client.post(payment_url).json()["paid_at"], first["paid_at"])
        dashboard = self.client.get("/api/dashboard/").json()
        self.assertEqual(Decimal(dashboard["boundary_today"]), Decimal("750.50"))
        self.assertEqual(dashboard["unpaid_today"]["count"], 0)

        self.assertEqual(self.client.delete(f"/api/jeepneys/{self.unit.id}/").status_code, 204)
        self.assertEqual(self.client.get("/api/jeepneys/").json(), [])
        self.assertEqual(BoundaryRecord.objects.filter(jeepney=self.unit).count(), 1)

    def test_request_cannot_be_declined_after_approval(self):
        self.client.force_login(self.user)
        borrow = BorrowRequest.objects.create(jeepney=self.unit, driver=self.driver, reason="Replacement")
        url = f"/api/requests/{borrow.id}/decision/"
        self.assertEqual(self.client.post(url, {"status": "approved"}).status_code, 400)
        self.unit.daily_boundary = Decimal("550.00")
        self.unit.save(update_fields=["daily_boundary"])
        self.assertEqual(self.client.post(url, {"status": "approved"}).status_code, 200)
        self.assertEqual(self.client.post(url, {"status": "approved"}).status_code, 200)
        charge = BoundaryRecord.objects.get(jeepney=self.unit, date=borrow.date)
        self.assertEqual((charge.driver_id, charge.amount, charge.paid_at), (self.driver.id, Decimal("550"), None))
        self.assertEqual(self.client.post(url, {"status": "declined"}).status_code, 409)
        borrow.refresh_from_db()
        self.assertEqual(borrow.status, BorrowRequest.Status.APPROVED)

    def test_route_endpoints_are_saved_and_must_form_two_valid_points(self):
        self.client.force_login(self.user)
        url = "/api/routes/"
        details = {"name": "Terminal route", "fare": "15.00", "distance": "4.50"}
        points = {
            "start_latitude": "15.179000", "start_longitude": "120.589000",
            "end_latitude": "15.190000", "end_longitude": "120.600000",
        }
        self.assertEqual(self.client.post(url, {**details, "start_latitude": "15"}).status_code, 400)
        self.assertEqual(self.client.post(url, {**details, **points, "end_longitude": "181"}).status_code, 400)
        created = self.client.post(url, {**details, **points})
        self.assertEqual(created.status_code, 201)
        detail_url = f"{url}{created.json()['id']}/"
        for field, coordinate in points.items():
            self.assertEqual(self.client.get(detail_url).json()[field], coordinate)

        updated = self.client.patch(detail_url, {"end_latitude": "15.200000"}, content_type="application/json")
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.json()["start_latitude"], points["start_latitude"])
        self.assertEqual(updated.json()["end_latitude"], "15.200000")

        legacy = self.client.post(url, {**details, "name": "Route without points"})
        self.assertEqual(legacy.status_code, 201)
        self.assertIsNone(legacy.json()["start_latitude"])

    @override_settings(TRACKER_API_TOKEN="tracker-test-token")
    def test_tracker_writes_with_token_and_operator_reads_per_unit(self):
        report = {"jeepney_id": self.unit.id, "latitude": 15.4834123, "longitude": 120.5931478, "speed": 14.5}
        url = "/api/tracking/location/"
        self.assertEqual(self.client.post(url, report, content_type="application/json").status_code, 401)
        headers = {"x-tracker-token": "tracker-test-token"}
        invalid = {**report, "latitude": 150}
        self.assertEqual(self.client.post(url, invalid, content_type="application/json", headers=headers).status_code, 400)
        self.assertEqual(self.client.post(url, report, content_type="application/json", headers=headers).status_code, 201)
        self.assertEqual(self.client.get("/api/tracking/latest/").status_code, 401)
        self.client.force_login(self.user)
        latest = self.client.get("/api/tracking/latest/", {"jeepney_id": self.unit.id}).json()
        self.assertEqual(latest["latitude"], report["latitude"])
        self.assertEqual(latest["longitude"], report["longitude"])
        self.assertEqual(self.client.get("/api/tracking/latest/", {"jeepney_id": self.unit.id + 1}).json(),
                         {"message": "No GPS data available"})
