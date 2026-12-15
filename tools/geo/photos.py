"""List free-licence reference photos of each landmark from Wikimedia Commons.

Walks Commons categories (the search backend is often "too busy"), two levels
deep, and records title, page URL, licence, author, size and geotag for every
JPEG/PNG. Writes docs/landmarks/photos.json. Nothing is downloaded; the
dossiers link to the Commons pages so each licence can be checked by eye.
Standard library only. Calls are spaced out because Commons throttles this host.
"""

from __future__ import annotations

import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from config import DOCS, USER_AGENT  # noqa: E402

API = "https://commons.wikimedia.org/w/api.php"
CATEGORIES = {
    "kasbah": ["Category:Medina of Hammamet", "Category:History of Hammamet", "Category:Views of Hammamet"],
    "la_rotonde": ["Category:Beaches of Nabeul", "Category:Buildings in Nabeul", "Category:Streets in Nabeul"],
    "sidi_mahrsi": ["Category:Neapolis (Nabeul)"],
    "beni_khiar_port": ["Category:Beni Khiar", "Category:Béni Khiar"],
    "tazarka": ["Category:Tazarka"],
}
PAUSE = 6.0


def api(params: dict) -> dict:
    url = API + "?" + urllib.parse.urlencode({**params, "format": "json"})
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT + " (landmark reference lookup)"})
    delay = 20
    for attempt in range(6):
        try:
            time.sleep(PAUSE)
            with urllib.request.urlopen(req, timeout=60) as r:
                data = json.load(r)
            if "error" in data:
                raise RuntimeError(data["error"].get("code"))
            return data
        except (urllib.error.HTTPError, RuntimeError) as e:
            code = getattr(e, "code", str(e))
            if attempt == 5:
                print(f"  giving up on {params.get('cmtitle') or params.get('titles', '')[:40]}: {code}")
                return {}
            print(f"  throttled ({code}), waiting {delay}s", flush=True)
            time.sleep(delay)
            delay = min(delay * 2, 120)
    return {}


def members(cat: str, depth: int, seen_cats: set[str]) -> list[str]:
    if cat in seen_cats or depth < 0:
        return []
    seen_cats.add(cat)
    files: list[str] = []
    cont: dict = {}
    while True:
        r = api({"action": "query", "list": "categorymembers", "cmtitle": cat, "cmtype": "subcat|file", "cmlimit": 200, **cont})
        if not r:
            break
        for m in r.get("query", {}).get("categorymembers", []):
            if m["ns"] == 6:
                files.append(m["title"])
            elif m["ns"] == 14:
                files += members(m["title"], depth - 1, seen_cats)
        cont = r.get("continue", {})
        if not cont:
            break
    return files


def info(titles: list[str]) -> list[dict]:
    out = []
    for i in range(0, len(titles), 50):
        r = api({
            "action": "query", "titles": "|".join(titles[i:i + 50]), "prop": "imageinfo|coordinates",
            "iiprop": "url|extmetadata|size", "iiextmetadatafilter": "LicenseShortName|Artist|DateTimeOriginal",
        })
        for page in r.get("query", {}).get("pages", {}).values():
            ii = (page.get("imageinfo") or [{}])[0]
            if not ii.get("url", "").split("?")[0].lower().endswith((".jpg", ".jpeg", ".png")):
                continue
            meta = ii.get("extmetadata", {})
            coords = (page.get("coordinates") or [{}])[0]
            out.append({
                "title": page["title"],
                "page": "https://commons.wikimedia.org/wiki/" + urllib.parse.quote(page["title"].replace(" ", "_")),
                "licence": meta.get("LicenseShortName", {}).get("value"),
                "author": meta.get("Artist", {}).get("value", "")[:120],
                "date": meta.get("DateTimeOriginal", {}).get("value"),
                "size": f"{ii.get('width')}x{ii.get('height')}",
                "lat": coords.get("lat"), "lon": coords.get("lon"),
            })
    return out


def main() -> None:
    results = {}
    for key, cats in CATEGORIES.items():
        seen: set[str] = set()
        titles: list[str] = []
        for c in cats:
            titles += members(c, 2, seen)
        titles = sorted(set(titles))
        photos = info(titles)
        results[key] = sorted(photos, key=lambda h: (h["lat"] is None, h["title"]))
        print(f"{key}: {len(seen)} categories, {len(results[key])} photos, {sum(1 for h in results[key] if h['lat'])} geotagged", flush=True)
    dest = DOCS / "landmarks" / "photos.json"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(results, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {dest}")


if __name__ == "__main__":
    main()
