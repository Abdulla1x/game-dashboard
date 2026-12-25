"""Prepared pictures for the new page: small cover, wide scene, trimmed logo, colours.

Python's standard library cannot resize an image, so the work is split. This module finds
the best original of each kind and hands it to the page. A worker there prepares it and
sends the result back, and this module checks that and keeps it.

The server alone decides what is still to do. `stamp` describes everything a picture could
be made from, and a picture is due when it was made from something else. That is why a
second start prepares nothing, and why two open windows cannot disagree.

`via` says what an original was. "icon" and "none" are stand-ins: the page draws a card, or
writes the name instead of a logo. Those are looked for again after a week.
"""

import base64
import binascii
import hashlib
import os
import struct
import threading
import time

import art
import config
import msstore
import storeinfo
import winpath

PICTURES_DIR = os.path.join(config.DATA_DIR, "pictures")
INDEX_JSON = os.path.join(config.DATA_DIR, "pictures.json")

KINDS = ("cover", "scene", "logo")   # what the page may send back
RECIPE = 1        # raise this when the worker makes pictures differently
MAX_BYTES = 700_000                  # base64 of this still fits in one request
_RETRY = 7 * 86400

# Exact sizes, except that a logo keeps its own shape within these limits.
_SIZES = {"cover": (480, 720), "scene": (1152, 648), "logo": (1280, 720)}
# Fields the page works out, each with its lowest and highest value.
_FACTS = {
    "cover": {"red": (0, 255), "green": (0, 255), "blue": (0, 255),
              "hue": (0, 360), "strength": (0, .09)},
    "scene": {"focus": (0, 100), "tile": bool, "dull": bool},
    "logo": {"spread": (0, 1), "light": (1, 21)},
}
_VIA = {
    "cover": ("own", "steam", "store", "saved", "icon", "none"),
    "scene": ("steam", "store", "cover", "icon", "none"),
    "logo": ("steam", "none"),
}
_STAND_IN = {"cover": ("icon", "none"), "scene": ("cover", "icon", "none"),
             "logo": ("none",), "wide": ("none",)}

_lock = threading.Lock()
_index = None


class Refused(ValueError):
    """An upload that will not be kept."""

    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


# -- what is on disk -----------------------------------------------------


def _records():
    """{game id: {kind: record}}. Kept in memory, because every /api/games reads it."""
    global _index
    if _index is None:
        loaded = config.read_json(INDEX_JSON, {})
        # A picture whose file was deleted is due again, instead of broken for good.
        _index = {game_id: {kind: record for kind, record in kinds.items()
                            if not record.get("file") or os.path.isfile(_path(record["file"]))}
                  for game_id, kinds in (loaded if isinstance(loaded, dict) else {}).items()}
    return _index


def _record(game_id, kind):
    with _lock:
        return (_records().get(game_id) or {}).get(kind) or {}


def _path(name):
    return os.path.join(PICTURES_DIR, name)


def _keep(game_id, kind, record, payload=None, extension="webp"):
    """Save one record, with its file when it has one. The name comes from the id alone."""
    record["t"] = int(time.time())
    with _lock:
        old = (_records().get(game_id) or {}).get(kind) or {}
        if payload:
            digest = hashlib.sha1(game_id.encode("utf-8")).hexdigest()[:16]
            record["file"] = f"{digest}.{kind}.{extension}"
            record["v"] = hashlib.sha1(payload).hexdigest()[:10]
            os.makedirs(PICTURES_DIR, exist_ok=True)
            tmp = _path(record["file"] + ".tmp")
            with open(tmp, "wb") as fh:
                fh.write(payload)
            os.replace(tmp, _path(record["file"]))
        if old.get("file") and old["file"] != record.get("file"):
            _remove(old["file"])
        _records().setdefault(game_id, {})[kind] = record
        config.write_json(INDEX_JSON, _records())
    return record


def _remove(name):
    try:
        os.remove(_path(name))
    except OSError:
        pass


def forget(game_id):
    with _lock:
        gone = _records().pop(game_id, None)
        for record in (gone or {}).values():
            if record.get("file"):
                _remove(record["file"])
        if gone:
            config.write_json(INDEX_JSON, _records())


def find(game_id, kind):
    """(path, version) of a kept picture, or (None, None)."""
    record = _record(game_id, kind)
    return (_path(record["file"]), record["v"]) if record.get("file") else (None, None)


# -- what each picture is made from --------------------------------------


def stamp(game, cfg, kind):
    """Everything this kind could be made from, as one short comparable string."""
    parts = [RECIPE, game.get("steam_appid"), msstore.reference(game)]
    if kind in ("cover", "scene"):
        parts.append(art._sources(game, cfg))
        own = game.get("art_override")
        if own:   # the same file name can hold a new picture
            try:
                parts.append(int(os.path.getmtime(winpath.native(own))))
            except OSError:
                pass
        else:
            parts.append(game["name"])   # written on the card of a game with no cover
    if kind in ("wide", "scene"):
        parts.append(game.get("heroes"))
    return hashlib.md5(repr(parts).encode("utf-8")).hexdigest()[:10]


def _due(record, kind, current):
    if record.get("from") != current:
        return True
    return (record.get("via") in _STAND_IN[kind]
            and time.time() - (record.get("t") or 0) > _RETRY)


def _kinds(game):
    """A game that is not installed, a launcher and a tool are only ever shown as a cover."""
    if game.get("installed", True) and game.get("type", "game") == "game":
        return [k for k in KINDS if not (k == "logo" and game.get("no_logo"))]
    return ["cover"]


def state(game, cfg):
    """What the page needs to draw this game, and what it is asked to prepare.

    Called for every game on every /api/games, so it reads memory only.
    """
    with _lock:
        records = dict(_records().get(game["id"]) or {})
    kinds = _kinds(game)
    # A hidden game keeps what it has, so its own page still looks right. Nothing is prepared.
    out = {"todo": [k for k in kinds if not game.get("hidden")
                    and _due(records.get(k) or {}, k, stamp(game, cfg, k))]}
    for kind in kinds + (["wide"] if "scene" in kinds else []):
        record = records.get(kind) or {}
        if record.get("file"):
            out[kind] = {"v": record["v"], "via": record["via"], **(record.get("facts") or {})}
            if kind == "logo":
                out[kind]["size"] = record["size"]
    return out


# -- originals -----------------------------------------------------------


def sniff(payload):
    """(extension, content type) of a picture by its first bytes, or None."""
    if payload[:3] == b"\xff\xd8\xff":
        return "jpg", "image/jpeg"
    if payload[:8] == b"\x89PNG\r\n\x1a\n":
        return "png", "image/png"
    if payload[:4] == b"RIFF" and payload[8:12] == b"WEBP":
        return "webp", "image/webp"
    if payload[:6] in (b"GIF87a", b"GIF89a"):
        return "gif", "image/gif"
    if payload[:2] == b"BM":
        return "bmp", "image/bmp"
    return None


def _read(path):
    try:
        with open(path, "rb") as fh:
            payload = fh.read()
    except (OSError, TypeError):
        return None
    return payload if sniff(payload) else None


def _download(url):
    payload = storeinfo.download(url) if url else None
    return payload if payload and sniff(payload) else None


def _on_disk(cfg, appid, name):
    """(path, hash) of a file in Steam's own cache, or (None, None).

    Newer games keep each file in a folder named after a hash. The same hash is part of its
    address online, which cannot be found any other way for a logo.
    """
    base = winpath.native(winpath.join(cfg["steam_root"], "appcache", "librarycache", str(appid)))
    try:
        entries = sorted(os.listdir(base))
    except OSError:
        return None, None
    if name in entries:
        return os.path.join(base, name), None
    for entry in entries:
        path = os.path.join(base, entry, name)
        if os.path.isfile(path):
            return path, entry
    return None, None


def _store(game, which):
    ref = msstore.reference(game)
    return _download(msstore.art(ref)[which]) if ref else None


def _cover(game, cfg):
    """The covers `art` keeps are mostly 300x450, so Steam's larger one comes first."""
    own = _read(winpath.native(game.get("art_override")))
    if own:
        return own, "own"
    chosen = _download((game.get("cover_chosen") or {}).get("url"))
    if chosen:
        return chosen, "own"
    for url in game.get("covers") or []:
        payload = _download(url)
        if payload:
            return payload, "steam"
    payload = _store(game, "cover")
    if payload:
        return payload, "store"
    path, kind = art.resolve(game, cfg)
    if kind == "cover" and _read(path):
        return _read(path), "saved"
    icon = _read(art._paths(game["id"])[1]) or art._package_logo(game.get("install_dir"))
    return (icon, "icon") if icon else (None, "none")


def _wide(game, cfg):
    heroes, appid = game.get("heroes") or [], game.get("steam_appid")
    double = [u for u in heroes if "library_hero_2x" in u]
    for url in double:
        payload = _download(url)
        if payload:
            return payload, "steam"
    if appid:
        payload = _read(_on_disk(cfg, appid, "library_hero.jpg")[0])
        if payload:
            return payload, "steam"
    for url in heroes:
        payload = _download(url) if url not in double else None
        if payload:
            return payload, "steam"
    payload = _store(game, "wide")
    return (payload, "store") if payload else (None, "none")


def _logo(game, cfg):
    """Steam only: the store's square "Logo" is an app icon, not the game's title."""
    appid = game.get("steam_appid")
    if not appid:
        return None, "none"
    path, folder = _on_disk(cfg, appid, "logo.png")
    base = f"{storeinfo.ASSETS}steam/apps/{appid}/"
    places = ([f"{base}{folder}/logo_2x.png"] if folder else []) + [base + "logo_2x.png"]
    for url in places:
        payload = _download(url)
        if payload:
            return payload, "steam"
    payload = _read(path) or _download(base + "logo.png")
    return (payload, "steam") if payload else (None, "none")


def _keep_wide(game, cfg):
    """The wide original is shown as it is, so unlike the others it is kept."""
    current = stamp(game, cfg, "wide")
    record = _record(game["id"], "wide")
    if not _due(record, "wide", current):
        return record
    payload, via = _wide(game, cfg)
    return _keep(game["id"], "wide", {"from": current, "via": via}, payload,
                 sniff(payload)[0] if payload else "")


def source(game, cfg, kind):
    """(bytes or None, via, stamp) of the original to prepare `kind` from.

    Raises storeinfo.Unreachable when that could not be settled, so that an evening without
    internet is not remembered as "this game has no art".
    """
    current = stamp(game, cfg, kind)
    if kind == "logo":
        payload, via = _logo(game, cfg)
        if not payload:   # nothing for the page to do
            _keep(game["id"], kind, {"from": current, "via": via})
        return payload, via, current
    if kind == "scene":
        wide = _keep_wide(game, cfg)
        payload = _read(_path(wide["file"])) if wide.get("file") else None
        if payload:
            return payload, wide["via"], current
    payload, via = _cover(game, cfg)
    if kind == "scene" and via not in ("icon", "none"):
        via = "cover"
    return payload, via, current


# -- what the page sends back --------------------------------------------


def webp_size(payload):
    """(width, height) of a complete, still WebP image, or None."""
    if len(payload) < 30 or payload[:4] != b"RIFF" or payload[8:12] != b"WEBP":
        return None
    if struct.unpack("<I", payload[4:8])[0] + 8 != len(payload):
        return None
    size, picture, at = None, False, 12
    while at + 8 <= len(payload):
        name, length = payload[at:at + 4], struct.unpack("<I", payload[at + 4:at + 8])[0]
        body = payload[at + 8:at + 8 + length]
        if len(body) != length:
            return None
        found = None
        if name == b"VP8X" and length >= 10:
            if body[0] & 2:
                return None   # animated
            found = (1 + int.from_bytes(body[4:7], "little"),
                     1 + int.from_bytes(body[7:10], "little"))
        elif name == b"VP8 " and length > 10 and body[3:6] == b"\x9d\x01\x2a":
            wide, high = struct.unpack("<HH", body[6:10])
            found, picture = (wide & 0x3FFF, high & 0x3FFF), True
        elif name == b"VP8L" and length > 5 and body[0] == 0x2F:
            bits = int.from_bytes(body[1:5], "little")
            found, picture = ((bits & 0x3FFF) + 1, (bits >> 14 & 0x3FFF) + 1), True
        if found and size and found != size:
            return None
        size = found or size
        at += 8 + length + (length & 1)
    return size if picture and at == len(payload) else None


def _checked_facts(kind, facts):
    fields = _FACTS[kind]
    if not isinstance(facts, dict) or set(facts) != set(fields):
        raise Refused(400, f"facts must be exactly: {', '.join(fields)}")
    for name, allowed in fields.items():
        value = facts[name]
        if allowed is bool:
            good = isinstance(value, bool)
        else:   # written so that NaN fails too
            good = (isinstance(value, (int, float)) and not isinstance(value, bool)
                    and allowed[0] <= value <= allowed[1])
        if not good:
            raise Refused(400, f"{name} is out of range")
    return dict(facts)


def keep(game, cfg, payload):
    """Check and store one prepared picture. Returns its record, or raises Refused.

    `data` is null for one case only: a logo that would be hard to read, where the answer
    is to write the name instead.
    """
    kind, via, data = payload.get("kind"), payload.get("via"), payload.get("data")
    if kind not in KINDS:
        raise Refused(400, f"kind must be one of: {', '.join(KINDS)}")
    if via not in _VIA[kind]:
        raise Refused(400, "unknown via")
    facts = _checked_facts(kind, payload.get("facts"))
    if payload.get("from") != stamp(game, cfg, kind):
        raise Refused(409, "made from something that has changed since")
    record = {"from": payload["from"], "via": via, "facts": facts}
    if data is None and kind == "logo":
        return _keep(game["id"], kind, record)

    if not isinstance(data, str) or len(data) > MAX_BYTES * 4 // 3 + 4:
        raise Refused(400, "the picture is missing or too large")
    try:
        picture = base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError):
        raise Refused(400, "the picture is not valid base64")
    size = webp_size(picture)
    if not size or len(picture) > MAX_BYTES:
        raise Refused(400, "the picture is not a complete WebP image")
    most = _SIZES[kind]
    if not (size[0] <= most[0] and size[1] <= most[1] if kind == "logo" else size == most):
        raise Refused(400, f"a {kind} must be {most[0]} x {most[1]}, not {size[0]} x {size[1]}")
    record["size"] = list(size)
    return _keep(game["id"], kind, record, picture)
