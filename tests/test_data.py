"""Checks of the update script. Run: python -m unittest discover tests"""
import contextlib, copy, io, json, shutil, sys, tempfile, unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import geometry, update_data as u, validate

square = lambda x, y, n: [[x, y], [x + n, y], [x + n, y + n], [x, y + n], [x, y]]


class Geometry(unittest.TestCase):
    def test_islands_packed_as_holes_become_land(self):
        g = geometry.regroup({"type": "Polygon", "coordinates": [square(20, 0, 1), square(0, 0, 10), square(2, 2, 2)]})
        self.assertTrue(geometry.contains(g, (8, 8)))
        self.assertTrue(geometry.contains(g, (20.5, .5)))
        self.assertFalse(geometry.contains(g, (3, 3)))  # a true hole stays a hole


class Pages(unittest.TestCase):
    def test_chief_of_staff_forms(self):
        for page in ("<p>Ana Ruiz , Chief of Staff</p>", "<p>Chief of Staff, Ana Ruiz</p>", "<p>Ana Ruiz</p><p>Chief of Staff</p>"):
            self.assertEqual(u.council_chief(page)["name"], "Ana Ruiz", page)
        self.assertIsNone(u.council_chief("<p>Ana Ruiz, Deputy Chief of Staff</p>"))

    def test_names_differing_only_in_punctuation_are_the_same(self):
        self.assertTrue(u.same_name("Jumaane D Williams", "Jumaane D. Williams"))


class Publishing(unittest.TestCase):
    cfg = json.loads((ROOT / "scripts/config.json").read_text())

    def test_published_data_passes(self):
        self.assertEqual(validate.check(ROOT / "site", self.cfg), [])

    def test_a_failed_check_leaves_the_published_map_unchanged(self):
        with tempfile.TemporaryDirectory() as tmp:
            site = Path(tmp) / "site"; shutil.copytree(ROOT / "site/data", site / "data"); shutil.copytree(ROOT / "site/photos", site / "photos")
            before = {p.name: p.read_bytes() for p in (site / "data").iterdir()}
            old = json.loads((site / "data/officials.json").read_text())

            def broken(stage, today):
                shutil.copytree(site, stage, dirs_exist_ok=True)
                new = copy.deepcopy(old)
                for r in new["districts"]["council"].values(): r["name"] = "Page Not Found"
                (stage / "data/officials.json").write_text(json.dumps(new)); return new, old
            with mock.patch.multiple(u, SITE=site, ROOT=Path(tmp), build=broken), mock.patch.object(sys, "argv", ["update_data.py"]), contextlib.redirect_stdout(io.StringIO()):
                with self.assertRaises(SystemExit) as stop: u.main()
            self.assertIn("not published", str(stop.exception))
            self.assertEqual(before, {p.name: p.read_bytes() for p in (site / "data").iterdir()})
            self.assertIn("FAILED", (Path(tmp) / "update-report.md").read_text())


if __name__ == "__main__": unittest.main()
