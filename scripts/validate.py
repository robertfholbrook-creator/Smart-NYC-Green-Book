#!/usr/bin/env python3
"""Checks that must pass before new data replaces the published map.
Run alone to check the data now in site/:  python scripts/validate.py"""
import json, sys
from pathlib import Path
import geometry

NAMED = ("council", "senate", "assembly", "congress")


def check(site, cfg, old=None):
    site, lim, errors = Path(site), cfg["limits"], []
    need = lambda ok, msg: None if ok else errors.append(msg)
    o = json.loads((site / "data/officials.json").read_text())
    for layer, c in cfg["boundaries"].items():
        g = json.loads((site / f"data/{layer}.geojson").read_text())
        ids = {str(f["id"]) for f in g["features"]}
        need(len(ids) == c["expected"], f"{layer}: {len(ids)} boundaries, expected {c['expected']}")
        need(all(f["geometry"] and f["geometry"]["coordinates"] for f in g["features"]), f"{layer}: a boundary has no geometry")
        people = o["boroughs"] if layer == "borough" else o["districts"][layer]
        need(ids == set(people), f"{layer}: officials and boundaries do not match: {sorted(ids ^ set(people))}")
    for name, c in cfg["control_points"].items():
        for layer in cfg["boundaries"]:
            g = json.loads((site / f"data/{layer}.geojson").read_text())
            hits = [f["id"] for f in g["features"] if geometry.contains(f["geometry"], c["point"])]
            need(len(hits) == 1, f"{layer}: {name} falls in {len(hits)} districts, expected 1")
            if layer in c: need(hits == [c[layer]], f"{layer}: {name} is in {hits}, expected {c[layer]}")
    for layer in NAMED:
        rows = list(o["districts"][layer].values())
        filled = [r for r in rows if not r.get("vacant")]
        need(len(rows) - len(filled) <= lim["max_vacancies_per_layer"], f"{layer}: {len(rows) - len(filled)} seats have no officeholder listed")
        need(len({r["name"] for r in filled}) == len(filled), f"{layer}: the same name appears in two districts")
        need(all(2 <= len(r["name"].split()) <= 7 and "<" not in r["name"] for r in filled), f"{layer}: a name is malformed")
        photos = [r for r in filled if r.get("photo") and (site / r["photo"]).exists()]
        need(len(photos) >= lim["min_portrait_share"][layer] * len(filled), f"{layer}: only {len(photos)} of {len(filled)} portraits retrieved")
        reach = [r for r in filled if r.get("phone") or r.get("email")]
        need(len(reach) >= lim["min_contact_share"] * len(filled), f"{layer}: only {len(reach)} of {len(filled)} have a phone or email")
        if old:
            before = old["districts"][layer]
            moved = sum(before.get(d, {}).get("name") != r["name"] for d, r in o["districts"][layer].items())
            need(moved <= lim["max_changed_share"] * len(rows), f"{layer}: {moved} of {len(rows)} names changed, which suggests the source page was misread")
    cbs = list(o["districts"]["community"].values())
    need(sum(bool(r["phone"]) for r in cbs) >= 56, "community: fewer than 56 boards have a phone number")
    need(sum(r["name"] != "Not published" for r in cbs) >= 50, "community: fewer than 50 boards list a district manager")
    need([r["key"] for r in o["citywide"]] == ["mayor", "advocate", "comptroller"], "citywide: Mayor, Public Advocate or Comptroller missing")
    for b in o["boroughs"].values():
        need(b["president"] and b["attorney"], f"{b['name']}: Borough President or District Attorney missing")
    need(len(o["agencies"]) >= lim["min_agencies"], f"agencies: only {len(o['agencies'])} agency heads identified")
    return errors


if __name__ == "__main__":
    root = Path(__file__).resolve().parent.parent
    errs = check(root / "site", json.loads((root / "scripts/config.json").read_text()))
    print("\n".join(f"FAILED: {e}" for e in errs) or "All checks passed.")
    sys.exit(bool(errs))
