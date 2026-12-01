from collections.abc import Mapping
from decimal import Decimal
from io import BytesIO

from PIL import Image, ImageOps
from django.conf import settings
from django.db import transaction
from rest_framework import serializers
from rest_framework.reverse import reverse

from .models import BoundaryPayment, BoundaryRecord, BorrowRequest, Driver, Jeepney, Route
from . import driver_storage


class RouteSerializer(serializers.ModelSerializer):
    coordinate_fields = ("start_latitude", "start_longitude", "end_latitude", "end_longitude")

    class Meta:
        model = Route
        fields = ["id", "name", "fare", "distance", "start_latitude", "start_longitude", "end_latitude", "end_longitude"]
        extra_kwargs = {
            "fare": {"min_value": Decimal("0")},
            "distance": {"min_value": Decimal("0.01")},
        }

    def validate(self, attrs):
        coordinates = [attrs.get(field, getattr(self.instance, field, None)) for field in self.coordinate_fields]
        if any(value is not None for value in coordinates):
            if any(value is None for value in coordinates):
                raise serializers.ValidationError("Choose both the start and end points on the map.")
            if coordinates[:2] == coordinates[2:]:
                raise serializers.ValidationError("Choose different start and end points.")
        return attrs


class FleetSerializer(serializers.ModelSerializer):
    def update(self, instance, validated_data):
        if validated_data:
            updated = type(instance).objects.filter(pk=instance.pk, archived=False).update(**validated_data)
            if not updated:
                raise serializers.ValidationError("This record has been archived.")
            instance.refresh_from_db()
        return instance


class JeepneySerializer(FleetSerializer):
    route_name = serializers.CharField(source="route.name", read_only=True, default=None)

    class Meta:
        model = Jeepney
        fields = ["id", "unit_no", "plate_no", "status", "route", "route_name", "archived", "daily_boundary"]
        read_only_fields = ["archived"]


class DriverSerializer(FleetSerializer):
    unit_no = serializers.CharField(source="jeepney.unit_no", read_only=True, default=None)
    photo = serializers.ImageField(write_only=True, required=False)
    photo_url = serializers.SerializerMethodField()
    license_photo = serializers.ImageField(write_only=True, required=False)
    license_photo_url = serializers.SerializerMethodField()
    national_id_photo = serializers.ImageField(write_only=True, required=False)
    national_id_photo_url = serializers.SerializerMethodField()

    image_limits = {"photo": (2, 640), "license_photo": (5, 1600), "national_id_photo": (5, 1600)}
    required_documents = {
        "license_photo": "Upload a photo of the driver's license.",
        "national_id_photo": "Upload a photo of the national ID.",
    }

    class Meta:
        model = Driver
        fields = [
            "id", "name", "address", "contact", "license", "license_expiry",
            "jeepney", "unit_no", "photo", "photo_url", "license_photo", "license_photo_url",
            "national_id_photo", "national_id_photo_url",
        ]

    def get_photo_url(self, driver):
        if driver.photo_type:
            return reverse("driver-photo", args=[driver.pk])
        return None

    def get_license_photo_url(self, driver):
        if driver.license_photo_type:
            return reverse("driver-license-photo", args=[driver.pk])
        return None

    def get_national_id_photo_url(self, driver):
        if driver.national_id_photo_type:
            return reverse("driver-national-id-photo", args=[driver.pk])
        return None

    def validate_jeepney(self, jeepney):
        if jeepney and jeepney.archived and (
            self.instance is None or self.instance.jeepney_id != jeepney.id
        ):
            raise serializers.ValidationError("Choose a registered jeepney.")
        return jeepney

    def to_internal_value(self, data):
        if isinstance(data, Mapping):
            errors = {
                field: f"The photo must be {max_mb} MB or smaller."
                for field, (max_mb, _) in self.image_limits.items()
                if getattr(data.get(field), "size", 0) > max_mb * 1024 * 1024
            }
            if errors:
                raise serializers.ValidationError(errors)
        return super().to_internal_value(data)

    def validate(self, attrs):
        missing = {
            field: message
            for field, message in self.required_documents.items()
            if field not in attrs and not getattr(self.instance, f"{field}_type", None)
        }
        if missing:
            raise serializers.ValidationError(missing)

        for field, (_, max_side) in self.image_limits.items():
            if field in attrs:
                attrs[field] = self.encode_image(attrs[field], field, max_side)
                attrs[f"{field}_type"] = "image/jpeg"
        return attrs

    @staticmethod
    def encode_image(upload, field, max_side):
        try:
            with Image.open(upload) as image:
                if image.format not in {"JPEG", "PNG", "WEBP"}:
                    raise serializers.ValidationError({field: "Choose a JPEG, PNG, or WebP image."})
                if image.width * image.height > 16_000_000:
                    raise serializers.ValidationError({field: "Choose a smaller image."})
                image.load()
                ImageOps.exif_transpose(image, in_place=True)
                image.thumbnail((max_side, max_side))
                if image.has_transparency_data:
                    rgba = image.convert("RGBA")
                    rgb = Image.new("RGB", rgba.size, "white")
                    rgb.paste(rgba, mask=rgba.getchannel("A"))
                else:
                    rgb = image.convert("RGB")
                output = BytesIO()
                rgb.save(output, format="JPEG", quality=88)
                return output.getvalue()
        except (OSError, ValueError, Image.DecompressionBombError) as exc:
            raise serializers.ValidationError({field: "Unable to read the image."}) from exc

    def create(self, validated_data):
        return self.save_images(None, validated_data)

    def update(self, instance, validated_data):
        return self.save_images(instance, validated_data)

    def save_images(self, instance, data):
        fields = [field for field in self.image_limits if field in data]
        if fields and not settings.SUPABASE_URL and (
            settings.DATABASES["default"]["ENGINE"] == "django.db.backends.postgresql"
            or any(getattr(instance, f"{f}_path", "") for f in fields)
        ):
            raise driver_storage.StorageError()
        if not fields or not settings.SUPABASE_URL:
            return super().create(data) if instance is None else super().update(instance, data)
        driver_storage.check_bucket()
        uploaded = []
        replaced = []
        try:
            with transaction.atomic():
                if instance is not None:
                    instance = Driver.objects.select_for_update().get(pk=instance.pk)
                for field in fields:
                    column = f"{field}_path"
                    if previous := getattr(instance, column, ""):
                        replaced.append(previous)
                    path = driver_storage.put_image(field, data[field], data[f"{field}_type"])
                    uploaded.append(path)
                    data[column] = path
                    data[field] = None
                result = super().create(data) if instance is None else super().update(instance, data)
                transaction.on_commit(lambda: driver_storage.discard_images(replaced))
                return result
        except Exception:
            driver_storage.discard_images(uploaded)
            raise


class RegisteredFleetSerializer(serializers.ModelSerializer):
    date = serializers.DateField()
    unit_no = serializers.CharField(source="jeepney.unit_no", read_only=True)
    driver_name = serializers.CharField(source="driver.name", read_only=True)

    def validate_jeepney(self, jeepney):
        if jeepney.archived:
            raise serializers.ValidationError("Choose a registered jeepney.")
        return jeepney

    def validate_driver(self, driver):
        if driver.archived:
            raise serializers.ValidationError("Choose a registered driver.")
        return driver


class PaymentSerializer(serializers.ModelSerializer):
    class Meta:
        model = BoundaryPayment
        fields = ["id", "amount", "reason", "recorded_at"]


class PaymentInput(serializers.Serializer):
    amount = serializers.DecimalField(max_digits=10, decimal_places=2)
    token = serializers.UUIDField()
    reason = serializers.CharField(required=False, allow_blank=True, max_length=250)


class BoundaryRecordSerializer(RegisteredFleetSerializer):
    payments = PaymentSerializer(many=True, read_only=True)
    paid = serializers.BooleanField(write_only=True, default=False)

    class Meta:
        model = BoundaryRecord
        fields = ["id", "jeepney", "unit_no", "driver", "driver_name", "date", "amount", "paid", "paid_at", "collected", "payments"]
        read_only_fields = ["paid_at", "collected"]
        extra_kwargs = {"amount": {"min_value": Decimal("0.01")}}


class BorrowRequestSerializer(RegisteredFleetSerializer):
    stale_gps = serializers.BooleanField(read_only=True)

    class Meta:
        model = BorrowRequest
        fields = ["id", "jeepney", "unit_no", "driver", "driver_name", "date", "reason", "status", "stale_gps", "shift_state", "started_at", "returned_at"]
        read_only_fields = ["status", "shift_state", "started_at", "returned_at"]
