import json
import logging
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from uuid import uuid4

from django.conf import settings
from rest_framework.exceptions import APIException


BUCKET = "driver-images"
IMAGE_FIELDS = ("photo", "license_photo", "national_id_photo")
logger = logging.getLogger(__name__)


class StorageError(APIException):
    status_code = 503
    default_detail = "Driver image storage is unavailable. Please try again."


def request(method, path, data=None, content_type="application/json"):
    key = settings.SUPABASE_STORAGE_KEY
    if not key or not settings.SUPABASE_URL.startswith("https://"):
        raise StorageError()
    headers = {"apikey": key, "Content-Type": content_type}
    if not key.startswith("sb_secret_"):
        headers["Authorization"] = f"Bearer {key}"
    req = Request(f"{settings.SUPABASE_URL}/storage/v1/{path}", data=data, method=method, headers=headers)
    try:
        with urlopen(req, timeout=15) as response:
            return response.read()
    except (HTTPError, URLError, OSError) as exc:
        raise StorageError() from exc


def check_bucket():
    metadata = json.loads(request("GET", f"bucket/{BUCKET}"))
    if metadata.get("public") is not False:
        raise StorageError("Driver images require a private storage bucket.")


def put_image(field, content, content_type):
    extension = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}[content_type]
    path = f"{field}/{uuid4().hex}.{extension}"
    request("POST", f"object/{BUCKET}/{path}", bytes(content), content_type)
    return path


def read_image(path):
    return request("GET", f"object/authenticated/{BUCKET}/{path}")


def discard_images(paths):
    if paths:
        try:
            request("DELETE", f"object/{BUCKET}", json.dumps({"prefixes": paths}).encode())
        except StorageError:
            logger.exception("Unable to remove superseded driver image objects: %s", paths)
