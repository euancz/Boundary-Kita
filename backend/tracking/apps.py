from django.apps import AppConfig
from django.db.backends.signals import connection_created


def select_application_schema(sender, connection, **kwargs):
    if connection.vendor == "postgresql":
        with connection.cursor() as cursor:
            cursor.execute("SET search_path TO boundary_kita")


class TrackingConfig(AppConfig):
    name = 'tracking'

    def ready(self):
        connection_created.connect(select_application_schema)
