#!/usr/bin/env python3
"""Rebuild the Smart NYC Green Book data from official public sources.

Writes to a staging folder, runs scripts/validate.py on it, and copies the result into
site/ only when every check passes. The published map is never partly updated.

  python scripts/update_data.py            retrieve, check, publish into site/
  python scripts/update_data.py --dry-run  retrieve and check only
"""
import argparse, concurrent.futures as cf, datetime as dt, hashlib, html, io, json, os, re, shutil
import subprocess, sys, tempfile, threading, time, urllib.parse, urllib.request
from pathlib import Path
from zoneinfo import ZoneInfo

import yaml
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
import geometry, validate

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
CFG = json.loads((ROOT / "scripts/config.json").read_text())
UA = "SmartNYCGreenBook/1.0"
CACHE = os.environ.get("GREENBOOK_CACHE")
ARCGIS = "https://services5.arcgis.com/GfwWNkhOj9bNBqoJ/arcgis/rest/services"
OPEN = "https://data.cityofnewyork.us"
RAW = "https://raw.githubusercontent.com"
BOROS = {1: "Manhattan", 2: "Bronx", 3: "Brooklyn", 4: "Queens", 5: "Staten Island"}
COUNTY = {1: "New York", 2: "Bronx", 3: "Kings", 4: "Queens", 5: "Richmond"}
notes = []


# ---------- helpers ----------
# Seconds between requests to one site. The Council's robots.txt asks for 10.
DELAY = {"council.nyc.gov": 10, "www.nysenate.gov": 1, "nyassembly.gov": 0.5}
locks, last = {h: threading.Lock() for h in DELAY}, {}


def fetch(url, host):
    if host == "www.nysenate.gov":  # serves the standard curl client, sent here under its own name
        return subprocess.run(["curl", "-fsSL", "--max-time", "60", url], check=True, capture_output=True).stdout
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def get(url, tries=3):
    """Retrieve a page. Set GREENBOOK_CACHE to a folder to reuse pages while developing."""
    url = urllib.parse.quote(url, safe=":/?&=%$,'()+;@~!*[]")
    host = urllib.parse.urlsplit(url).netloc
    saved = CACHE and Path(CACHE) / hashlib.sha256(url.encode()).hexdigest()
    if saved and saved.exists(): return saved.read_bytes()
    for n in range(tries):
        try:
            if host in DELAY:
                with locks[host]:
                    time.sleep(max(0, last.get(host, 0) + DELAY[host] - time.time()))
                    last[host] = time.time()
                    body = fetch(url, host)
            else:
                body = fetch(url, host)
            if saved: saved.parent.mkdir(parents=True, exist_ok=True); saved.write_bytes(body)
            return body
        except Exception:
            if n == tries - 1: raise
            time.sleep(3 * (n + 1))


def text(url): return get(url).decode("utf-8", "replace")
def jget(url): return json.loads(get(url))


def optional(url):
    """Pages whose absence should not stop the update."""
    try:
        return text(url)
    except Exception as e:
        notes.append(f"Not retrieved: {url} ({e})")
        return ""


def clean(s):
    s = html.unescape(re.sub(r"<[^>]+>", " ", s or ""))
    return re.sub(r"\s+", " ", re.sub(r"[\x00-\x1f\u200b]", " ", s)).strip(" ,")


def lines(fragment):
    return [c for c in (clean(p) for p in re.split(r"<br\s*/?>|</p>|</div>|\n", fragment)) if c]


def phone(s):
    d = re.sub(r"\D", "", re.split(r"(?i)\s*(?:ext|x)\b", s or "")[0])
    d = d[1:] if len(d) == 11 and d[0] == "1" else d
    return f"{d[:3]}-{d[3:6]}-{d[6:]}" if len(d) == 10 else None


def link(u):
    if not u: return None
    return u if u.startswith("http") else "https://" + u.lstrip("/")


def person(r):
    mi = clean(r.get("m_i"))
    return clean(" ".join(filter(None, [r.get("first_name"), mi + "." if len(mi) == 1 else mi, r.get("last_name"), re.sub(r"^,?\s*Esq\.?$", "", r.get("name_suffix") or "")])))
def same_name(a, b): return re.sub(r"[^a-z]", "", (a or "").lower()) == re.sub(r"[^a-z]", "", (b or "").lower())
def person_vacant(name): return "vacant" in name.lower()


# ---------- boundaries ----------
FIELD = {"borough": "BoroCode", "council": "CounDist", "community": "BoroCD",
         "assembly": "AssemDist", "senate": "StSenDist", "congress": "CongDist"}


def boundaries(layer):
    q = urllib.parse.urlencode({"where": "1=1", "outFields": "*", "outSR": 4326, "f": "geojson",
                                "maxAllowableOffset": 0.00005, "geometryPrecision": 5})
    data = jget(f"{ARCGIS}/{CFG['boundaries'][layer]['service']}/FeatureServer/0/query?{q}")
    feats = []
    for f in data["features"]:
        props = {k.lower(): v for k, v in f["properties"].items()}
        n = int(props[FIELD[layer].lower()])
        if layer == "community" and n % 100 > 20:
            continue  # parks and airports that sit outside the 59 community districts
        feats.append({"type": "Feature", "id": n, "properties": {"id": n}, "geometry": geometry.regroup(f["geometry"])})
    return {"type": "FeatureCollection", "features": sorted(feats, key=lambda f: f["id"])}


# ---------- officials ----------
def council():
    page = text("https://council.nyc.gov/districts/")
    out = {}
    for row in re.findall(r"<tr>(.*?)</tr>", page, re.S):
        m = re.search(r'council\.nyc\.gov/district-(\d+)/', row)
        n = re.search(r'data-member-name="([^"]*)"', row)
        if not m: continue
        d, name = int(m[1]), clean(n[1]) if n else ""
        img = re.search(r'<img[^>]+src="([^"]+)"', row)
        mail = re.search(r'mailto:([^"]+)', row)
        role = re.match(r"((?:Deputy )?Speaker|(?:Majority|Minority) (?:Leader|Whip))\s+", name)
        name = re.sub(r"^Dr\.\s+", "", name[role.end():] if role else name)
        out[d] = {"name": name, "title": f"Council Member, {role[1]}" if role else "Council Member",
                  "url": f"https://council.nyc.gov/district-{d}/", "email": clean(mail[1]) if mail else None,
                  "_img": img[1] if img else None}

    def detail(d):
        page = optional(out[d]["url"])
        offices = council_offices(page)
        out[d]["offices"] = offices
        out[d]["phone"] = next((o["phone"] for o in offices if o["phone"]), None)
        s = re.search(r'href="(https://council\.nyc\.gov/[^"]+/staff/)"', page)
        if s:
            st = re.sub(r"<(script|style).*?</\1>|<!--.*?-->", "", optional(s[1]), flags=re.S)
            out[d]["chief"] = council_chief(st)
    with cf.ThreadPoolExecutor(6) as ex: list(ex.map(detail, out))
    return out


SKIP = r"[:!]$|^For |^Contact "  # labels and instructions within the address block
def council_offices(page):
    """The contact block lists 'District Office' and 'Legislative Office', each with an address and telephone lines."""
    t = lines(re.sub(r"<(script|style).*?</\1>|<!--.*?-->", "", page, flags=re.S))
    end = next((i for i, l in enumerate(t) if l.startswith("We're located at")), len(t))
    first = next((i for i in range(end) if re.match(r"(District|Legislative) Office\b", t[i]) and any(phone(x) for x in t[i:i + 8])), end)
    out = []
    for l in t[first:end]:
        m = re.match(r"(District Office|Legislative Office)\b[:\s]*(.*)$", l)
        named = re.match(r"(.{3,40}\bOffice)$", m[2] if m else l)
        if m or named:
            out.append({"label": named[1] if named else m[1], "address": [] if named or not m[2] or re.search(SKIP, m[2]) else [m[2]], "phone": None})
        elif re.search(r"\bfax\b", l, re.I): continue
        elif phone(l): out[-1]["phone"] = out[-1]["phone"] or phone(l)
        elif not out[-1]["phone"] and len(l) < 70 and not re.search(SKIP, l) and "@" not in l and not re.search(r"hours|phone|tel\b", l, re.I): out[-1]["address"].append(l)
    return [o | {"address": ", ".join(a.strip(" ,") for a in o["address"])} for o in out if o["phone"] or o["address"]]


def council_chief(page):
    """Staff pages write the entry as 'Name, Chief of Staff', 'Chief of Staff, Name', or with the name on the line above."""
    t = lines(re.sub(r"<(script|style).*?</\1>|<!--.*?-->", "", page, flags=re.S))
    role, name = r"(?:Interim |Acting )?Chief of Staff\b", r"([A-ZÀ-Þ][^,@|–:]{2,45}?)"
    for i, l in enumerate(t):
        m = re.match(rf"{name}\s*[,.–|-]\s*{role}", l) or re.match(rf"{role}\s*[,:–-]\s*{name}$", l)
        who = m[1] if m else None
        if not who and re.match(role, l) and len(l) < 45:
            who = next((x for x in reversed(t[max(0, i - 2):i]) if re.fullmatch(name, x) and not re.search(r"staff|\(", x, re.I)), None)
        if who and 2 <= len(who.split()) <= 5:
            mail = re.search(r"\S+@council\.nyc\.gov", " ".join(t[i:i + 2]))
            return {"name": clean(who), "email": mail and mail[0]}
    return None


def senate(districts):
    page = text("https://www.nysenate.gov/senators-committees")
    out = {}
    for block in re.split(r'<div class="c-senator-block">', page)[1:]:
        href = re.findall(r'href="(https://www\.nysenate\.gov/senators/[^"]+)"', page[:page.find(block)])[-1]
        d = re.search(r"(\d+)(?:st|nd|rd|th) District", block)
        n = re.search(r'nys-senator--name">([^<]+)', block)
        img = re.search(r'<img[^>]+?\ssrc="([^"]+)"', block)
        if d and n and int(d[1]) in districts:
            out[int(d[1])] = {"name": clean(n[1]), "title": "State Senator", "url": href,
                              "_img": "https://www.nysenate.gov" + html.unescape(img[1]) if img else None}

    def detail(d):
        page = optional(out[d]["url"] + "/contact")
        t = clean(re.sub(r"<(script|style).*?</\1>", "", page, flags=re.S))
        t = t[t.find("Contact Senator"):]
        offices = [{"label": clean(m[1]).title(), "address": clean(m[2]).replace(" ,", ","), "phone": phone(m[3])} for m in re.finditer(
            r"((?:District|Albany|Satellite|Staten Island|Brooklyn|Bronx|Queens|Manhattan) Office)\s+((?:\d|Legislative Office).{8,150}?)\s*Phone:\s*([\d().\-\s]{10,16})", t, re.I)]
        out[d]["offices"] = offices
        local = sorted(offices, key=lambda o: "Albany" in o["label"])  # district offices first
        out[d]["phone"] = next((o["phone"] for o in local if o["phone"]), None)
        m = re.search(r"Email Address:\s*(\S+@nysenate\.gov)", t)
        out[d]["email"] = m[1] if m else None
        out[d]["chief"] = senate_chief(t)
    with cf.ThreadPoolExecutor(6) as ex: list(ex.map(detail, out))
    return out


def senate_chief(t):
    """'Office Contacts' lists name, title, phone and email in turn. Deputies are not chiefs."""
    sec = re.search(r"Office Contacts:(.*?)(?:Media Inquiries|Send a message|$)", t)
    for part in re.split(r"(?<=\.gov)\s|(?<=\.com)\s", sec[1] if sec else ""):
        m = re.match(r"\s*([A-ZÀ-Þ][\w.'’\- ]{3,40}?),?\s+((?:Deputy )?)Chief[ -]of[ -]Staff\b(.*)", part, re.I)
        if m and not m[2]:
            mail = re.search(r"\S+@\S+", m[3]); ph = re.search(r"Phone:\s*([\d().\- ]{10,16})", m[3])
            return {"name": m[1].strip(), "email": mail[0] if mail else None, "phone": phone(ph[1]) if ph else None}
    return None


def assembly(districts):
    page = text("https://nyassembly.gov/mem/")
    out = {}
    for sid, block in re.findall(r'<section class="mem-item" id="(\d+)">(.*?)</section>', page, re.S):
        d = int(sid)
        if d not in districts: continue
        n = re.search(r'class="mem-name"><a[^>]*href="([^"]+)">(.*?)<span', block, re.S)
        if not n: continue
        img = re.search(r'<img[^>]*?\ssrc="([^"]+)"', block)
        mail = re.search(r'mailto:([^"]+)', block)
        offices = []
        for a in re.findall(r'class="full-addr[^"]*">(.*?)</div>', block, re.S):
            parts = lines(a)
            nums = [p for p in parts if phone(p) and "fax" not in p.lower()]
            addr = ", ".join(p for p in parts if not re.search(r"\d{3}-\d{3}-\d{4}", p))
            offices.append({"label": "Albany Office" if "Albany" in addr else "District Office",
                            "address": addr, "phone": phone(nums[0]) if nums else None})
        out[d] = {"name": clean(n[2]), "title": "Assembly Member", "url": "https://nyassembly.gov" + n[1],
                  "email": clean(mail[1]) if mail else None, "offices": offices,
                  "phone": next((o["phone"] for o in offices if o["phone"]), None),
                  "_img": "https://nyassembly.gov" + img[1] if img else None}
    return out


def congress(districts, today):
    base = f"{RAW}/unitedstates/congress-legislators/main"
    people = yaml.load(get(f"{base}/legislators-current.yaml"), Loader=yaml.CSafeLoader)
    local = {o["id"]["bioguide"]: o["offices"] for o in yaml.load(get(f"{base}/legislators-district-offices.yaml"), Loader=yaml.CSafeLoader)}
    out = {}
    for p in people:
        t = p["terms"][-1]
        if t["type"] != "rep" or t["state"] != "NY" or t["district"] not in districts: continue
        if t["end"] < today.isoformat():
            notes.append(f"Congressional District {t['district']}: listed term ended {t['end']}")
            continue
        b = p["id"]["bioguide"]
        offices = [{"label": "Washington Office", "address": t.get("address"), "phone": phone(t.get("phone"))}]
        for o in local.get(b, []):
            addr = ", ".join(str(o[k]) for k in ("address", "suite", "city") if o.get(k))
            offices.insert(-1, {"label": "District Office", "address": f"{addr}, NY {o.get('zip', '')}".strip(), "phone": phone(o.get("phone"))})
        out[t["district"]] = {"name": p["name"].get("official_full"), "title": "U.S. Representative", "url": t.get("url"),
                              "email": None, "contact_form": t.get("contact_form") or t.get("url"), "offices": offices,
                              "phone": next((o["phone"] for o in offices if o["phone"]), None), "term_end": t["end"],
                              "_img": f"{RAW}/unitedstates/images/gh-pages/congress/450x550/{b}.jpg"}
    return out


def community():
    rows = jget(f"{OPEN}/resource/ruf7-3wgc.json?$limit=200")
    codes = {v: k for k, v in BOROS.items()}
    out = {}
    for r in rows:
        num = re.search(r"\d+", r["community_board"])
        b = codes.get(r["borough"].strip())
        if not (num and b): continue
        d = b * 100 + int(num[0])
        out[d] = {"name": clean(r.get("cb_district_manager")) or "Not published", "title": "District Manager",
                  "board": f"{BOROS[b]} Community Board {int(num[0])}", "chair": clean(r.get("cb_chair")) or None,
                  "neighborhoods": clean(r.get("neighborhoods")), "phone": phone(r.get("cb_office_phone")),
                  "email": clean(r.get("cb_office_email")) or None, "url": link((r.get("cb_website") or {}).get("url")),
                  "meeting": clean(r.get("cb_board_meeting")) or None,
                  "offices": [{"label": "Board Office", "address": clean(r.get("cb_office_address")), "phone": phone(r.get("cb_office_phone"))}]}
    return out


HEAD = [r"^(acting |interim )?commissioner\b(?! of deeds)", r"^(police|fire|dss|dss/hra) commissioner$", r"^special commissioner of investigation$", r"officer (&|and) (commissioner|director)$", r"^(acting |interim )?chancellor$", r"^corporation counsel$",
        r"^chief medical examiner", r"^(acting |interim )?administrator$", r"^city clerk",
        r"^(acting |interim )?(president\b.*(chief executive officer|ceo)|president$|chief executive officer)", r"^(acting |interim )?chair(man|woman|person)?( and.*)?$",
        r"^(acting |interim )?director$", r"^(acting |interim )?executive director(/counsel)?$", r"^chief actuary"]
NOT_AGENCY = re.compile(r"^(Borough President|Borough Histor|City Council$|Comptroller|Public Advocate|Mayor, Office of the|District Attorney|Municipal Credit|Fire Museum|GrowNYC)")


def greenbook(rows):
    def title(r): return clean(r.get("office_title"))
    def entry(r, t=None, **kw):
        e = {"name": person(r), "title": t or title(r), "agency": clean(r.get("agency_name")), "url": link(r.get("agency_website")),
             "phone": phone(r.get("phone_1")) or phone(r.get("division_primary_phone")) or phone(r.get("agency_primary_phone")),
             "address": clean(", ".join(filter(None, [r.get("address"), r.get("city"), " ".join(filter(None, [r.get("state"), r.get("zip_code")]))])))}
        e.update(kw)
        return e
    def find(agency, pattern, div=None):
        return next((r for r in rows if r.get("agency_name", "").startswith(agency) and re.search(pattern, title(r), re.I)
                     and (div is None or div in r.get("division_name", ""))), None)
    def chief(agency, div=None):
        found = [r for r in rows if r.get("agency_name", "").startswith(agency) and re.match(r"chief of staff\b", title(r), re.I)
                 and (r.get("division_name") is None or div and div in r["division_name"] or r.get("division_name") == "Chief of Staff")]
        found = [r for r in found if not person_vacant(person(r))]
        return "; ".join(person(r) for r in found) and {"name": "; ".join(person(r) for r in found),
                 "phone": phone(found[0].get("phone_1")), "email": None} or None

    top = []
    for key, agency, pat, t in (("mayor", "Mayor, Office of the", r"^mayor of", "Mayor"),
                                ("advocate", "Public Advocate", r"^public advocate$", "Public Advocate"),
                                ("comptroller", "Comptroller", r"^comptroller$", "Comptroller")):
        r = find(agency, pat)
        if r: top.append(entry(r, t, key=key, chief=chief(agency)))
    deputies = [entry(r) for r in rows if r.get("agency_name") == "Mayor, Office of the" and re.match(r"(first )?deputy mayor\b", title(r), re.I)]
    boro = {}
    for b, name in BOROS.items():
        r = find(f"Borough President - {name}", r"^(borough president|president of the borough)")
        d = find("District Attorney", r"^district attorney$", f"{COUNTY[b]} County")
        boro[b] = {"president": entry(r, "Borough President", key=f"bp-{b}", chief=chief(f"Borough President - {name}")) if r else None,
                   "attorney": entry(d, f"District Attorney, {COUNTY[b]} County", key=f"da-{b}", chief=chief("District Attorney", f"{COUNTY[b]} County")) if d else None}
    agencies = []
    for a in sorted({r["agency_name"] for r in rows if r.get("section") == "City" and r.get("agency_name")}):
        if NOT_AGENCY.match(a): continue
        mine = [r for r in rows if r.get("agency_name") == a and not person_vacant(person(r))]
        # A head is listed at the top of the agency, or in a division named for the head's own office.
        mine.sort(key=lambda r: bool(r.get("division_name")))
        directors = [r for r in mine if title(r).lower() == "director" and not r.get("division_name")]
        if len(directors) != 1: directors = []  # a rank that several people share is not the agency head
        mine = [r for r in mine if title(r).lower() != "director" or r in directors]
        hit = next((r for p in HEAD for r in mine if re.search(p, title(r), re.I)
                    and (not r.get("division_name") or re.search(r"commissioner|administrator|executive|office of the", r["division_name"], re.I))), None)
        if hit: agencies.append(entry(hit, agency=clean(a)))
        else: notes.append(f"No agency head identified in the Green Book: {a}")
    return top, deputies, boro, agencies


# ---------- portraits ----------
def portrait(url, dest, crop=None):
    raw = get(url)
    im = Image.open(io.BytesIO(raw))
    if im.mode in ("P", "LA", "RGBA"):
        im = im.convert("RGBA"); bg = Image.new("RGBA", im.size, "#e3dccf"); bg.alpha_composite(im); im = bg
    im = im.convert("RGB"); w, h = im.size
    if crop:
        im = im.crop((int(crop[0] * w), int(crop[1] * h), int(crop[2] * w), int(crop[3] * h))); w, h = im.size
    if w / h > 0.8:
        nw = int(h * 0.8); im = im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    else:
        nh = int(w / 0.8); im = im.crop((0, int((h - nh) * 0.15), w, int((h - nh) * 0.15) + nh))
    im.thumbnail((320, 400), Image.LANCZOS)
    dest.parent.mkdir(parents=True, exist_ok=True)
    im.save(dest, "JPEG", quality=82, optimize=True)
    return hashlib.sha256(raw).hexdigest()[:16]


def attach_portraits(people, old, stage):
    """people: list of (key, record). A photo is used only when it belongs to the current officeholder."""
    def one(item):
        key, rec = item
        src, crop = rec.pop("_img", None), rec.pop("_crop", None)
        prev = old.get(key) or {}
        same = same_name(prev.get("name"), rec["name"])
        dest = stage / "photos" / f"{key}.jpg"
        if src:
            try:
                digest = portrait(src, dest, crop)
                if not same and prev.get("photo_hash") == digest:
                    dest.unlink(); notes.append(f"{key}: the site still shows the previous officeholder's portrait; omitted for {rec['name']}")
                    return
                rec.update(photo=f"photos/{key}.jpg", photo_hash=digest, photo_source=rec.pop("_page", None) or rec.get("url"))
                return
            except Exception as e:
                notes.append(f"{key}: portrait not retrieved ({e})")
        rec.pop("_page", None)
        if same and prev.get("photo") and (SITE / prev["photo"]).exists():
            dest.parent.mkdir(parents=True, exist_ok=True); shutil.copy(SITE / prev["photo"], dest)
            rec.update({k: prev.get(k) for k in ("photo", "photo_hash", "photo_source")})
    with cf.ThreadPoolExecutor(8) as ex: list(ex.map(one, people))


def flat(o):
    """Every person with a portrait slot, keyed by file name."""
    out = {f"{layer}-{d}": r for layer in ("council", "senate", "assembly", "congress") for d, r in o["districts"][layer].items()}
    out.update({r["key"]: r for r in o["citywide"]})
    for b in o["boroughs"].values():
        out.update({r["key"]: r for r in (b["president"], b["attorney"]) if r})
    return out


def build(stage, today):
    old = json.loads((SITE / "data/officials.json").read_text()) if (SITE / "data/officials.json").exists() else None
    (stage / "data").mkdir(parents=True)
    with cf.ThreadPoolExecutor(6) as ex:
        geo = dict(zip(CFG["boundaries"], ex.map(boundaries, CFG["boundaries"])))
    for layer, g in geo.items():
        (stage / f"data/{layer}.geojson").write_text(json.dumps(g, separators=(",", ":")))
    ids = {layer: {f["id"] for f in g["features"]} for layer, g in geo.items()}
    with cf.ThreadPoolExecutor(8) as ex:
        jobs = {"council": ex.submit(council), "senate": ex.submit(senate, ids["senate"]), "assembly": ex.submit(assembly, ids["assembly"]),
                "congress": ex.submit(congress, ids["congress"], today), "community": ex.submit(community),
                "gb": ex.submit(jget, f"{OPEN}/resource/mdcw-n682.json?$limit=50000"),
                "gbmeta": ex.submit(jget, f"{OPEN}/api/views/mdcw-n682.json"), "cbmeta": ex.submit(jget, f"{OPEN}/api/views/ruf7-3wgc.json")}
        r = {k: j.result() for k, j in jobs.items()}
    top, deputies, boro, agencies = greenbook(r["gb"])
    for layer in ("council", "senate", "assembly", "congress"):
        for d in ids[layer]:
            rec = r[layer].get(d)
            if not rec or not rec["name"] or person_vacant(rec["name"]):
                r[layer][d] = {"name": "Vacant or not yet listed", "title": (next(iter(r[layer].values()))["title"]), "vacant": True, "offices": [],
                               "url": (rec or {}).get("url"), "email": (rec or {}).get("email"), "phone": (rec or {}).get("phone")}
        for d, rec in r[layer].items(): rec.setdefault("chief", None)
    stamp = lambda m: dt.datetime.fromtimestamp(m["rowsUpdatedAt"], dt.timezone.utc).date().isoformat()
    o = {"year": today.year, "checked": today.isoformat(),
         "source_dates": {"greenbook": stamp(r["gbmeta"]), "community_boards": stamp(r["cbmeta"])},
         "districts": {k: {str(d): r[k][d] for d in sorted(r[k])} for k in ("council", "senate", "assembly", "congress", "community")},
         "boroughs": {str(b): {"name": BOROS[b], **v} for b, v in boro.items()}, "citywide": top, "deputies": deputies, "agencies": agencies}
    people = flat(o)
    for key, rec in people.items():
        p = CFG["portraits"].get(key)
        if key in CFG["official_pages"]: rec["url"] = CFG["official_pages"][key]
        if p and p["name"] in rec["name"]: rec.update(_img=p["image"], _page=p["page"], _crop=p.get("crop"))
    attach_portraits(list(people.items()), flat(old) if old else {}, stage)
    # After a State and federal election, official rosters can lag the start of a term.
    if old and old["year"] < today.year and today.year % 2 == 1:
        for layer, label in (("senate", "State Senate"), ("assembly", "State Assembly"), ("congress", "U.S. House")):
            if all(old["districts"][layer].get(d, {}).get("name") == rec["name"] for d, rec in o["districts"][layer].items()):
                notes.append(f"{label}: no names changed after the election; the official roster may not be updated yet")
                o.setdefault("pending", []).append(label)
    (stage / "data/officials.json").write_text(json.dumps(o, ensure_ascii=False, indent=1))
    slim = lambda rec: {k: rec.get(k) for k in ("name", "title", "phone", "email", "url", "photo") if rec.get(k)}
    w = {"year": o["year"], "checked": o["checked"],
         **{k: {d: slim(rec) | ({"board": rec["board"]} if "board" in rec else {}) for d, rec in v.items()} for k, v in o["districts"].items()},
         "borough": {b: slim(v["president"]) for b, v in o["boroughs"].items() if v["president"]}}
    (stage / "data/widget.json").write_text(json.dumps(w, ensure_ascii=False, separators=(",", ":")))
    return o, old


def changes(old, new):
    if not old: return ["First data build."]
    a, b = flat(old), flat(new)
    a.update({f"community-{d}": r for d, r in old["districts"]["community"].items()})
    b.update({f"community-{d}": r for d, r in new["districts"]["community"].items()})
    a.update({f"agency: {r['agency']}": r for r in old["agencies"]}); b.update({f"agency: {r['agency']}": r for r in new["agencies"]})
    return [f"{k}: {a.get(k, {}).get('name', 'none')} -> {b.get(k, {}).get('name', 'none')}" for k in sorted(set(a) | set(b))
            if not same_name(a.get(k, {}).get("name"), b.get(k, {}).get("name"))]


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--dry-run", action="store_true"); args = ap.parse_args()
    today = dt.datetime.now(ZoneInfo("America/New_York")).date()
    with tempfile.TemporaryDirectory() as tmp:
        stage = Path(tmp) / "site"
        new, old = build(stage, today)
        errors = validate.check(stage, CFG, old)
        diff = changes(old, new)
        report = [f"# Data update {today}", "", f"Information year: {new['year']}", "", "## Checks", ""]
        report += [f"- FAILED: {e}" for e in errors] or ["- All checks passed."]
        report += ["", "## Changed officials", ""] + ([f"- {c}" for c in diff] or ["- None."])
        report += ["", "## Notes", ""] + ([f"- {n}" for n in sorted(notes)] or ["- None."])
        (ROOT / "update-report.md").write_text("\n".join(report) + "\n")
        print("\n".join(report))
        if errors: sys.exit("The update was not published. The existing map data is unchanged.")
        if args.dry_run: return
        for p in (stage / "data").iterdir(): shutil.copy(p, SITE / "data" / p.name)
        shutil.rmtree(SITE / "photos", ignore_errors=True); shutil.copytree(stage / "photos", SITE / "photos")


if __name__ == "__main__":
    main()
