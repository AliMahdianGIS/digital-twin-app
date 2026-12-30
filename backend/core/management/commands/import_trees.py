import csv
import io
import random
import re
import urllib.request
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction

from core.models import Tree
from core.species import form_of, kind_of

EXPORT_URL = (
    "https://api.data.amsterdam.nl/v1/bomen/stamgegevens"
    "?_format=csv&_fields=id,geometrie,boomhoogteklasseActueel,typeObject,soortnaam"
)

# Register height class (first letter) -> height range in metres.
HEIGHTS = {
    "a": (3, 6),
    "b": (6, 9),
    "c": (9, 12),
    "d": (12, 15),
    "e": (15, 18),
    "f": (18, 24),
    "g": (24, 30),
}
UNKNOWN_HEIGHT = (7, 13)


class Command(BaseCommand):
    help = "Replace all trees with the current contents of Amsterdam's tree register."

    def add_arguments(self, parser):
        parser.add_argument("csv", nargs="?", help="use this CSV export instead of downloading it")
        parser.add_argument(
            "--minimum",
            type=int,
            default=100_000,
            help="stop without changing anything when fewer trees are found (default: %(default)s)",
        )

    def handle(self, *args, **options):
        if options["csv"]:
            text = Path(options["csv"]).read_text(encoding="utf-8-sig")
        else:
            self.stdout.write("Downloading the tree register (about a minute)...")
            request = urllib.request.Request(EXPORT_URL, headers={"Accept-Crs": "EPSG:4326"})
            with urllib.request.urlopen(request, timeout=600) as response:
                text = response.read().decode("utf-8-sig")

        rng = random.Random(1)  # fixed seed: same input gives the same heights
        trees = []
        stumps = skipped = 0
        for row in csv.DictReader(io.StringIO(text)):
            if row["typeObject"] == "Stobbe":
                stumps += 1
                continue
            point = re.search(r"POINT \((\S+) (\S+)\)", row["geometrie"])
            if not point:
                skipped += 1
                continue
            low, high = HEIGHTS.get(row["boomhoogteklasseActueel"][:1], UNKNOWN_HEIGHT)
            species = row["soortnaam"].strip()
            if species == "Onbekend":  # Dutch for unknown
                species = ""
            trees.append(
                (
                    int(row["id"]),
                    f"SRID=4326;POINT({float(point[1])} {float(point[2])})",
                    rng.uniform(low, high),
                    species,
                    int(kind_of(species)),
                    int(form_of(species)),
                )
            )

        if len(trees) < options["minimum"]:
            raise CommandError(f"Only {len(trees)} trees found; the export looks wrong. Nothing changed.")

        # One transaction: the map keeps the old trees until the new ones are complete.
        # COPY loads 300,000 rows in seconds, where bulk_create takes about a minute.
        with transaction.atomic(), connection.cursor() as cursor:
            Tree.objects.all().delete()
            with cursor.copy(
                "COPY core_tree (register_id, location, height, species, kind, form) FROM STDIN"
            ) as copy:
                for tree in trees:
                    copy.write_row(tree)
        self.stdout.write(
            self.style.SUCCESS(
                f"{len(trees)} trees imported. Left out: {stumps} stumps, {skipped} without a position."
            )
        )
