from django.contrib import admin
from .models import BoundaryRecord, BorrowRequest, Driver, Jeepney, GPSLog, Route

admin.site.register([BorrowRequest, Driver, Route])


@admin.register(BoundaryRecord)
class BoundaryAdmin(admin.ModelAdmin):
    list_display = ("date", "jeepney", "driver", "amount", "collected", "paid_at")

    def get_readonly_fields(self, request, obj=None):
        fields = ("collected", "paid_at")
        if obj and obj.payments.exists():
            return fields + ("amount", "jeepney", "driver", "date")
        return fields


@admin.register(Jeepney)
class JeepneyAdmin(admin.ModelAdmin):
    list_display = (
        'unit_no',
        'plate_no',
        'route',
        'status',
        'archived',
    )
    search_fields = ('unit_no', 'plate_no')


@admin.register(GPSLog)
class GPSLogAdmin(admin.ModelAdmin):
    exclude = ('speed',)
    list_display = (
        'jeepney',
        'latitude',
        'longitude',
        'recorded_at'
    )
    list_filter = ('jeepney',)
