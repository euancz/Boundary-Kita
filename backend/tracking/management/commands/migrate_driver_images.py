import json

from django.core.management import BaseCommand, CommandError
from django.db import transaction

from tracking import driver_storage as storage
from tracking.models import Driver


class Command(BaseCommand):
    help = "Verify the private driver-images bucket and copy legacy photos into it."

    def add_arguments(self, parser):
        parser.add_argument("--create-bucket", action="store_true")

    def handle(self, *args, **options):
        if options["create_bucket"]:
            buckets = json.loads(storage.request("GET", "bucket"))
            if not any(bucket["id"] == storage.BUCKET for bucket in buckets):
                storage.request("POST", "bucket", json.dumps({
                    "id": storage.BUCKET, "name": storage.BUCKET, "public": False,
                    "allowed_mime_types": ["image/jpeg", "image/png", "image/webp"],
                }).encode())
        storage.check_bucket()
        moved = 0
        for field in storage.IMAGE_FIELDS:
            pending = Driver.objects.filter(**{f"{field}__isnull": False, f"{field}_path": ""})
            for pk in pending.order_by("pk").values_list("pk", flat=True).iterator(chunk_size=50):
                path = None
                try:
                    with transaction.atomic():
                        driver = pending.select_for_update().filter(pk=pk).first()
                        if driver is None:
                            continue
                        original = bytes(getattr(driver, field))
                        path = storage.put_image(field, original, getattr(driver, f"{field}_type"))
                        if storage.read_image(path) != original:
                            raise CommandError(f"Verification failed for driver {pk}, {field}.")
                        Driver.objects.filter(pk=pk).update(**{field: None, f"{field}_path": path})
                except Exception:
                    if path:
                        storage.discard_images([path])
                    raise
                moved += 1
        self.stdout.write(f"Verified and moved {moved} images.")
