import struct
import tempfile
from pathlib import Path

from django.contrib.gis.geos import Point
from django.core.management import CommandError, call_command
from django.test import SimpleTestCase, TestCase

from .models import Tree
from .species import TreeForm, TreeKind, form_of, kind_of

CSV = """id,geometrie,boomhoogteklasseActueel,typeObject,soortnaam
1,SRID=4326;POINT (4.9 52.37),c. 9 tot 12 m.,Boom vrij uitgroeiend,Prunus serrulata 'Kanzan'
2,SRID=4326;POINT (4.9 52.37),,Stobbe,Tilia
3,,c. 9 tot 12 m.,Boom vrij uitgroeiend,Tilia
4,SRID=4326;POINT (4.8 52.3),,Boom vrij uitgroeiend,Onbekend
"""


class ImportTreesTests(TestCase):
    def run_import(self, **options):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "trees.csv"
            path.write_text(CSV, encoding="utf-8")
            call_command("import_trees", str(path), verbosity=0, stdout=open("/dev/null", "w"), **options)

    def test_replaces_trees_and_leaves_out_stumps(self):
        Tree.objects.create(register_id=99, location=Point(4.9, 52.3), height=5)
        self.run_import(minimum=1)
        self.assertEqual(list(Tree.objects.order_by("id").values_list("register_id", flat=True)), [1, 4])
        first, unknown = Tree.objects.order_by("id")
        self.assertTrue(9 <= first.height <= 12)
        self.assertTrue(7 <= unknown.height <= 13)
        self.assertAlmostEqual(first.location.x, 4.9)
        self.assertEqual((first.species, first.kind), ("Prunus serrulata 'Kanzan'", TreeKind.PINK_BLOSSOM))
        self.assertEqual(first.form, TreeForm.LOW)
        self.assertEqual((unknown.species, unknown.kind), ("", TreeKind.OTHER))

    def test_short_export_keeps_existing_trees(self):
        Tree.objects.create(register_id=99, location=Point(4.9, 52.3), height=5)
        with self.assertRaises(CommandError):
            self.run_import()
        self.assertEqual(Tree.objects.get().register_id, 99)


class KindOfTests(SimpleTestCase):
    def test_exceptions_come_before_their_genus(self):
        for species, kind in {
            "Quercus robur": TreeKind.BROWN,
            "Quercus rubra": TreeKind.RED,
            "Quercus ilex": TreeKind.EVERGREEN,
            "Acer campestre": TreeKind.YELLOW,
            "Acer platanoides 'Royal Red'": TreeKind.PURPLE,
            "Fagus sylvatica 'Dawyck Purple'": TreeKind.PURPLE,
            "Prunus avium": TreeKind.WHITE_BLOSSOM,
            "Prunus sargentii": TreeKind.PINK_BLOSSOM,
            "Prunus cerasifera 'Nigra'": TreeKind.PURPLE,
            "Magnolia kobus": TreeKind.WHITE_BLOSSOM,
            "Pinus nigra": TreeKind.EVERGREEN,
            "Picea abies": TreeKind.CONIFER,
            "Metasequoia glyptostroboides": TreeKind.BARE_CONIFER,
            "Alnus glutinosa": TreeKind.OTHER,
            "": TreeKind.OTHER,
        }.items():
            with self.subTest(species):
                self.assertEqual(kind_of(species), kind)


class FormOfTests(SimpleTestCase):
    def test_garden_forms_differ_from_their_species(self):
        for species, form in {
            "Quercus robur": TreeForm.BROAD,
            "Quercus robur 'Fastigiata'": TreeForm.COLUMN,
            "Populus nigra 'Italica'": TreeForm.COLUMN,
            "Populus nigra": TreeForm.ROUND,
            "Betula pendula": TreeForm.BIRCH,
            "Fagus sylvatica 'Pendula'": TreeForm.WEEPING,
            "Salix sepulcralis 'Chrysocoma'": TreeForm.WEEPING,
            "Salix alba": TreeForm.FEATHERY,
            "Prunus avium": TreeForm.LOW,
            "Pinus nigra": TreeForm.PINE,
            "Larix decidua": TreeForm.CONE,
            "": TreeForm.ROUND,
        }.items():
            with self.subTest(species):
                self.assertEqual(form_of(species), form)

    def test_kind_and_form_fit_in_one_byte(self):
        self.assertLess(max(TreeKind.values), 16)
        self.assertLess(max(TreeForm.values), 16)


class TreesApiTests(TestCase):
    def test_binary_layout(self):
        Tree.objects.create(register_id=1, location=Point(4.9, 52.27001), height=10, kind=8, form=7)  # south
        Tree.objects.create(register_id=2, location=Point(4.72001, 52.43999), height=4)  # north-west
        Tree.objects.create(register_id=3, location=Point(4.5, 52.37), height=10)  # outside
        body = self.client.get("/api/trees/").content

        self.assertEqual(len(body), 32 + 2 * 6)
        west, north, width, height = struct.unpack("<4d", body[:32])
        self.assertAlmostEqual(west, (4.72 + 180) / 360, places=9)
        self.assertAlmostEqual(width, 0.36 / 360, places=9)
        self.assertTrue(0 < north < 0.5 and height > 0)
        x1, y1, x2, y2 = struct.unpack("<4H", body[32:40])
        self.assertTrue(x1 < 10 and y1 < 10)  # sorted: north-west cell first
        self.assertEqual(x2, 32768)
        self.assertGreater(y2, 65500)
        self.assertEqual(list(body[40:]), [20, 50, 0, 8 + 16 * 7])

    def test_unchanged_trees_answer_304_until_the_next_import(self):
        Tree.objects.create(register_id=1, location=Point(4.9, 52.37), height=10)
        etag = self.client.get("/api/trees/")["ETag"]
        again = self.client.get("/api/trees/", headers={"If-None-Match": etag})
        self.assertEqual(again.status_code, 304)
        Tree.objects.create(register_id=2, location=Point(4.9, 52.37), height=10)
        changed = self.client.get("/api/trees/", headers={"If-None-Match": etag})
        self.assertEqual(changed.status_code, 200)

    def test_empty_database(self):
        response = self.client.get("/api/trees/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.content), 32)
