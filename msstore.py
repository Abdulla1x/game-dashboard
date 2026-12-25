"""Art from the Microsoft Store, for games Steam does not have.

Only exact answers: an Xbox game is asked for by its package name, and a few others by their
product id below. There is no search by name, because a wrong picture is worse than none.
No key is needed, and answers are cached.
"""

import json
import os
import re
import threading
import time
import urllib.parse

import config
import storeinfo
import titles

STORE_JSON = os.path.join(config.DATA_DIR, "ms_store.json")

_CATALOG = "https://displaycatalog.mp.microsoft.com/v7.0/products"
_WHERE = "market=US&languages=en-us"
_IMAGES = "//store-images.s-microsoft.com/"
# The originals are PNGs of up to 6 MB. The store makes a JPEG when asked.
_AS_JPEG = "?q=90&w={w}&h={h}&format=jpg"

_PRODUCTS = {titles.key(name): product for name, product in (
    ("VALORANT", "9NKCCHCFTHV2"),
    ("Roblox", "9PMF91N3LZ3M"),
    ("Roblox Player", "9PMF91N3LZ3M"),
    ("Fortnite", "BT5P2X999VH2"),
    ("GTA The Trilogy Definitive Edition", "9MXMJFNZMVWD"),
    ("Grand Theft Auto: The Trilogy - The Definitive Edition", "9MXMJFNZMVWD"),
)}
_PACKAGE = re.compile(r"^xbox:([A-Za-z0-9.\-]+_[a-z0-9]{13})(?:!|$)")

_lock = threading.Lock()


def reference(game):
    """What to ask the store for, or None for a game it is not asked about."""
    package = _PACKAGE.match(game["id"])
    if package:
        return "package:" + package.group(1)
    if game.get("steam_appid"):
        return None
    product = _PRODUCTS.get(titles.key(game.get("found_name") or game["name"]))
    return "product:" + product if product else None


def _address(kind, value):
    if kind == "product":
        return f"{_CATALOG}?bigIds={value}&{_WHERE}"
    return (f"{_CATALOG}/lookup?{_WHERE}&alternateId=PackageFamilyName"
            f"&value={urllib.parse.quote(value)}")


def _largest(images, purpose):
    found = [i for i in images if i.get("ImagePurpose") == purpose
             and str(i.get("Uri")).startswith(_IMAGES) and i.get("Width") and i.get("Height")]
    if not found:
        return None
    best = max(found, key=lambda i: i["Width"])
    return "https:" + best["Uri"] + _AS_JPEG.format(w=best["Width"], h=best["Height"])


def art(ref):
    """{"cover", "wide"}: addresses, or None for what the store lacks.

    Raises storeinfo.Unreachable when the store did not answer, so that is never cached.
    """
    with _lock:
        cache = config.read_json(STORE_JSON, {})
    known = cache.get(ref) if isinstance(cache, dict) else None
    if storeinfo.fresh(known):
        return known

    raw = storeinfo.download(_address(*ref.split(":", 1)))
    try:
        products = json.loads(raw or b"{}").get("Products") or [{}]
        images = (products[0].get("LocalizedProperties") or [{}])[0].get("Images") or []
    except (ValueError, AttributeError, IndexError):
        raise storeinfo.Unreachable("the Microsoft Store sent something unreadable")
    found = {"cover": _largest(images, "Poster"), "wide": _largest(images, "SuperHeroArt"),
             "t": int(time.time())}
    with _lock:
        cache = config.read_json(STORE_JSON, {})
        config.write_json(STORE_JSON, {**(cache if isinstance(cache, dict) else {}), ref: found})
    return found
