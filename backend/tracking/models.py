
from datetime import timedelta

from django.core.validators import MaxValueValidator, MinValueValidator
from django.conf import settings
from django.db import models
from django.utils import timezone


class Route(models.Model):
    name = models.CharField(max_length=120, unique=True)
    fare = models.DecimalField(max_digits=8, decimal_places=2)
    distance = models.DecimalField(max_digits=8, decimal_places=2)
    start_latitude = models.DecimalField(max_digits=9, decimal_places=6, blank=True, null=True,
                                         validators=[MinValueValidator(-90), MaxValueValidator(90)])
    start_longitude = models.DecimalField(max_digits=9, decimal_places=6, blank=True, null=True,
                                          validators=[MinValueValidator(-180), MaxValueValidator(180)])
    end_latitude = models.DecimalField(max_digits=9, decimal_places=6, blank=True, null=True,
                                       validators=[MinValueValidator(-90), MaxValueValidator(90)])
    end_longitude = models.DecimalField(max_digits=9, decimal_places=6, blank=True, null=True,
                                        validators=[MinValueValidator(-180), MaxValueValidator(180)])

    def __str__(self):
        return self.name

class Jeepney(models.Model):
    daily_boundary = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True,
                                         validators=[MinValueValidator(0)])
    unit_no = models.CharField(max_length=50, unique=True)
    plate_no = models.CharField(max_length=50)
    status = models.CharField(
        max_length=20,
        default="active"
    )
    route = models.ForeignKey(Route, on_delete=models.PROTECT, blank=True, null=True)
    archived = models.BooleanField(default=False)

    def __str__(self):
        return self.unit_no


class GPSLog(models.Model):
    jeepney = models.ForeignKey(
        Jeepney,
        on_delete=models.CASCADE,
        related_name="gps_logs"
    )

    latitude = models.DecimalField(
        max_digits=10,
        decimal_places=7
    )

    longitude = models.DecimalField(
        max_digits=10,
        decimal_places=7
    )

    speed = models.FloatField(default=0)

    recorded_at = models.DateTimeField(
        auto_now_add=True
    )

    def __str__(self):
        return f"{self.jeepney.unit_no} - {self.recorded_at}"

    class Meta:
        indexes = [models.Index(fields=["jeepney", "-recorded_at", "-id"])]


class Driver(models.Model):
    name = models.CharField(max_length=120)
    address = models.CharField(max_length=250)
    contact = models.CharField(max_length=40)
    license = models.CharField(max_length=50, unique=True)
    license_expiry = models.DateField()
    jeepney = models.ForeignKey(Jeepney, on_delete=models.PROTECT, blank=True, null=True)
    photo = models.BinaryField(blank=True, null=True)
    photo_type = models.CharField(max_length=20, blank=True)
    license_photo = models.BinaryField(blank=True, null=True)
    license_photo_type = models.CharField(max_length=20, blank=True)
    national_id_photo = models.BinaryField(blank=True, null=True)
    national_id_photo_type = models.CharField(max_length=20, blank=True)
    photo_path = models.CharField(max_length=160, blank=True, db_default="", editable=False)
    license_photo_path = models.CharField(max_length=160, blank=True, db_default="", editable=False)
    national_id_photo_path = models.CharField(max_length=160, blank=True, db_default="", editable=False)
    archived = models.BooleanField(default=False)

    def __str__(self):
        return self.name


class DriverAccount(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    driver = models.OneToOneField(Driver, on_delete=models.PROTECT)


class BoundaryRecord(models.Model):
    jeepney = models.ForeignKey(Jeepney, on_delete=models.PROTECT)
    driver = models.ForeignKey(Driver, on_delete=models.PROTECT)
    date = models.DateField(default=timezone.localdate)
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    paid_at = models.DateTimeField(blank=True, null=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["jeepney", "date"], name="one_boundary_per_unit_day")
        ]


class BorrowRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        DECLINED = "declined", "Declined"

    driver = models.ForeignKey(Driver, on_delete=models.PROTECT)
    jeepney = models.ForeignKey(Jeepney, on_delete=models.PROTECT)
    date = models.DateField(default=timezone.localdate)
    reason = models.CharField(max_length=500)
    status = models.CharField(max_length=10, choices=Status, default=Status.PENDING)

    started_at = models.DateTimeField(null=True, blank=True)
    returned_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=[field], condition=models.Q(started_at__isnull=False, returned_at__isnull=True),
                                    name=f"one_open_shift_per_{field}")
            for field in ("driver", "jeepney")
        ]

    @property
    def shift_state(self):
        if self.status != self.Status.APPROVED:
            return self.status
        if self.returned_at:
            return "returned"
        past = self.date < timezone.localdate()
        if self.started_at:
            return "overdue" if past else "on road"
        return "missed" if past else "reserved"

    @classmethod
    def stale_shifts(cls):
        cutoff = timezone.now() - timedelta(minutes=10)
        recent = GPSLog.objects.filter(jeepney_id=models.OuterRef("jeepney_id"), recorded_at__gte=cutoff)
        return cls.objects.filter(started_at__lt=cutoff, returned_at__isnull=True).filter(~models.Exists(recent))
