from pathlib import Path
from tempfile import TemporaryDirectory

from django.core.management import BaseCommand, CommandError, call_command
from django.db import connections, transaction


class Command(BaseCommand):
    help = "Create the private PostgreSQL schema and optionally copy local records into an empty installation."

    def add_arguments(self, parser):
        parser.add_argument("--import-sqlite", action="store_true")

    def handle(self, *args, **options):
        target = connections["default"]
        if target.vendor != "postgresql":
            raise CommandError("Set DATABASE_URL in backend/.env to your Supabase Session pooler URI first.")
        if options["import_sqlite"]:
            source = connections["sqlite_source"]
            if not Path(source.settings_dict["NAME"]).is_file():
                raise CommandError("SQLite source file does not exist. Check BOUNDARY_SQLITE_PATH.")

        with target.cursor() as cursor:
            cursor.execute("CREATE SCHEMA IF NOT EXISTS boundary_kita")
        call_command("migrate", interactive=False, stdout=self.stdout)
        if not options["import_sqlite"]:
            return

        # Preserve explicit IDs and resolve Django's generated permissions by natural key.
        from django.apps import apps
        from django.contrib.admin.models import LogEntry
        from django.contrib.auth.models import Group, User

        models = [User, Group, LogEntry, *apps.get_app_config("tracking").get_models()]
        with TemporaryDirectory() as folder, transaction.atomic():
            # Exclude writes during the emptiness check and import, including a concurrent import.
            with target.cursor() as cursor:
                tables = ", ".join(target.ops.quote_name(model._meta.db_table) for model in models)
                cursor.execute(f"LOCK TABLE {tables} IN SHARE ROW EXCLUSIVE MODE")
            if any(model.objects.exists() for model in models):
                raise CommandError("The destination already contains records. Import requires an empty installation.")
            fixture = Path(folder) / "boundary.json"
            with transaction.atomic(using="sqlite_source"), fixture.open("w", encoding="utf-8") as output:
                call_command(
                    "dumpdata", "auth.group", "auth.user", "tracking", "admin.logentry",
                    database="sqlite_source", use_natural_foreign_keys=True, stdout=output,
                )
            call_command("loaddata", str(fixture), stdout=self.stdout)
        self.stdout.write(self.style.SUCCESS("Imported SQLite records with their original IDs."))
