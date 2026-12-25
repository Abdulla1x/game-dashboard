"""Cover art resolution.

Nothing landscape is ever served as-is: cropping a header into a 2:3 tile throws away
two thirds of it. Where a wide banner is all that exists, it gets letterboxed onto a
generated card instead.

Order: local Steam cache -> art the scanner supplied (Epic's own store art) -> Steam's
servers, by the appid the scan settled on -> SteamGridDB (needs a key) -> a letterboxed
Steam header -> a card generated from the executable's own icon -> generated placeholder.
Each hit is cached under data/art/, and `art_sources.json` records what it was made from.

Results carry a `kind`, which says whether it is a real cover. Everything except
`placeholder` fills the tile edge to edge: a `cover` is real 2:3 art, while a `card` is
drawn here from the exe's 256px icon on a colour sampled from that icon. Bare `icon` is
only reached when the icon exists but could not be decoded to build a card from.
"""

import base64
import hashlib
import json
import os
import re
import struct
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

import config
import peicon
import storeinfo
import titles
import winpath
import winshell

_CDN = "https://cdn.cloudflare.steamstatic.com/steam/apps/{appid}/library_600x900.jpg"

# SteamGridDB carries portrait covers for the many things Steam has no appid for —
# launchers, Epic/Riot exclusives, mod clients. Needs a free key in config.json.
_SGDB_SEARCH = "https://www.steamgriddb.com/api/v2/search/autocomplete/{term}"
_SGDB_BY_STEAM = "https://www.steamgriddb.com/api/v2/games/steam/{appid}"
_SGDB_GRIDS = ("https://www.steamgriddb.com/api/v2/grids/game/{gid}"
               "?dimensions=600x900,342x482&types=static&nsfw=false")

_UA = {"User-Agent": "Mozilla/5.0 (compatible; game-dashboard/1.0)"}


# -- fetching ------------------------------------------------------------


def _download(url, dest):
    try:
        req = urllib.request.Request(url, headers=_UA)
        with urllib.request.urlopen(req, timeout=25) as resp:
            if resp.status != 200:
                return False
            payload = resp.read()
    except (urllib.error.URLError, OSError) as exc:
        return False
    if len(payload) < 1024:
        return False
    with open(dest, "wb") as fh:
        fh.write(payload)
    return True


# Portrait only. Newer Steam builds name the portrait "library_capsule.jpg" where older
# ones used "library_600x900.jpg". The landscape "library_header.jpg" is deliberately not
# here: at 460x215 in a 2:3 tile it gets cropped to the middle third and loses the title,
# and a card generated from the game's own icon reads better than that.
_LOCAL_ART_NAMES = (
    "library_600x900_2x.jpg",
    "library_600x900.jpg",
    "library_capsule_2x.jpg",
    "library_capsule.jpg",
)

# Landscape. Never served as-is — a 2:3 tile would crop away two thirds of it — but it
# can be letterboxed into a card, which beats a lettered placeholder.
_LOCAL_WIDE_NAMES = ("library_header.jpg", "header.jpg")


def _local_steam_cover(cfg, appid):
    """Find Steam's own cached art for an appid.

    Older Steam wrote these files directly into librarycache/<appid>/. Newer builds
    put each one inside its own hash-named subdirectory, so both layouts are searched
    — without this, installed games fall through to the network and then to a 32px
    exe icon, even though Steam already has the real cover on disk.
    """
    base = winpath.native(
        winpath.join(cfg["steam_root"], "appcache", "librarycache", str(appid))
    )
    if not os.path.isdir(base):
        return None

    found = {}
    try:
        entries = os.listdir(base)
    except OSError:
        return None

    for entry in entries:
        full = os.path.join(base, entry)
        if os.path.isdir(full):
            for name in _LOCAL_ART_NAMES:
                nested = os.path.join(full, name)
                if name not in found and os.path.exists(nested):
                    found[name] = nested
        elif entry in _LOCAL_ART_NAMES:
            found.setdefault(entry, full)

    for name in _LOCAL_ART_NAMES:
        path = found.get(name)
        if path and os.path.getsize(path) > 2048:
            return path
    return None


def _local_steam_wide(cfg, appid):
    """Steam's landscape header for an appid, if that is all it has."""
    base = winpath.native(
        winpath.join(cfg["steam_root"], "appcache", "librarycache", str(appid))
    )
    if not os.path.isdir(base):
        return None
    try:
        entries = os.listdir(base)
    except OSError:
        return None

    for entry in entries:
        full = os.path.join(base, entry)
        if os.path.isdir(full):
            for name in _LOCAL_WIDE_NAMES:
                nested = os.path.join(full, name)
                if os.path.exists(nested) and os.path.getsize(nested) > 2048:
                    return nested
        elif entry in _LOCAL_WIDE_NAMES and os.path.getsize(full) > 2048:
            return full
    return None


def _extract_icon(exe_path, dest_png):
    """Write the executable's icon to `dest_png`, as large as it can be had.

    The PE resource directory usually holds a 256px icon; PowerShell's
    ExtractAssociatedIcon is capped at 32px, so it is only the fallback for binaries
    with no icon resource of their own.
    """
    if peicon.write_largest_icon(exe_path, dest_png):
        return True

    script = (
        "Add-Type -AssemblyName System.Drawing; "
        f"$i=[System.Drawing.Icon]::ExtractAssociatedIcon('{winpath.windows(exe_path)}'); "
        f"$i.ToBitmap().Save('{winpath.windows(dest_png)}',"
        "[System.Drawing.Imaging.ImageFormat]::Png)"
    )
    winshell.run(script, timeout=30)
    return os.path.exists(dest_png) and os.path.getsize(dest_png) > 200


# -- SteamGridDB ---------------------------------------------------------

_sgdb_offline = False


def reset_network_state():
    """Forget that lookups failed, so a corrected API key takes effect immediately.

    Tiles that settled for an icon card or a placeholder are retried on their own: the key
    is part of what `_sources` describes, so a new one makes every such attempt outdated.
    """
    global _sgdb_offline
    _sgdb_offline = False


class KeyRefused(Exception):
    """SteamGridDB does not accept the saved key."""


def _sgdb_ask(url, key):
    """The `data` of a SteamGridDB answer, or None when it has nothing there.

    Raises KeyRefused or storeinfo.Unreachable. Neither ever contains the key.
    """
    try:
        req = urllib.request.Request(url, headers={**_UA, "Authorization": f"Bearer {key}"})
        with urllib.request.urlopen(req, timeout=20) as resp:
            payload = json.load(resp)
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            raise KeyRefused("SteamGridDB does not accept the key")
        if exc.code == 404:
            return None
        raise storeinfo.Unreachable(f"SteamGridDB answered {exc.code}")
    except (urllib.error.URLError, OSError, ValueError) as exc:
        raise storeinfo.Unreachable(f"SteamGridDB: {exc}")
    return payload.get("data") if isinstance(payload, dict) else None


def _sgdb_get(url, key):
    """_sgdb_ask for the automatic covers: None on any problem, and then none for the rest of
    the run, rather than paying the timeout for every remaining game."""
    global _sgdb_offline
    if _sgdb_offline:
        return None
    try:
        return _sgdb_ask(url, key)
    except (KeyRefused, storeinfo.Unreachable) as exc:
        print(f"[art] {exc}; not asking again in this run")
        _sgdb_offline = True
        return None


def _sgdb_key(cfg):
    return (cfg.get("steamgriddb_key") or "").strip()


def _steamgriddb_cover(game, cfg, dest):
    key = _sgdb_key(cfg)
    if not key:
        return False

    gid = None
    appid = game.get("steam_appid")
    if appid:
        found = _sgdb_get(_SGDB_BY_STEAM.format(appid=appid), key)
        if isinstance(found, dict):
            gid = found.get("id")

    if not gid:
        term = urllib.parse.quote(game["name"], safe="")
        results = _sgdb_get(_SGDB_SEARCH.format(term=term), key) or []
        for item in results:
            if not isinstance(item, dict) or not item.get("id"):
                continue
            # Same guard as the Steam name search: an unrelated top hit is worse
            # than no art at all.
            if titles.compare(game["name"], item.get("name") or ""):
                gid = item["id"]
                break

    if not gid:
        return False

    grids = _sgdb_get(_SGDB_GRIDS.format(gid=gid), key) or []
    for grid in grids:
        url = isinstance(grid, dict) and grid.get("url")
        if url and _download(url, dest):
            return True
    return False


def steamgriddb_offers(name, appid, cfg):
    """[(title, author, address, small address)] of everything SteamGridDB has, for the picker.

    The game Steam's number stands for comes first, then the best three by name: somebody looks
    at the pictures, so a wrong game among them does no harm.
    """
    key = _sgdb_key(cfg)
    if not key:
        raise KeyRefused("no key")
    games = {}
    if appid:
        found = _sgdb_ask(_SGDB_BY_STEAM.format(appid=appid), key)
        if isinstance(found, dict) and found.get("id"):
            games[found["id"]] = found.get("name") or name
    results = _sgdb_ask(_SGDB_SEARCH.format(term=urllib.parse.quote(name, safe="")), key) or []
    for item in [r for r in results if isinstance(r, dict) and r.get("id")][:3]:
        games.setdefault(item["id"], item.get("name") or name)
    out = []
    for gid, title in games.items():
        for grid in _sgdb_ask(_SGDB_GRIDS.format(gid=gid), key) or []:
            if isinstance(grid, dict) and trusted(grid.get("url")):
                small = grid.get("thumb")
                author = (grid.get("author") or {}).get("name") or ""
                out.append((title, author, grid["url"], small if trusted(small) else grid["url"]))
    return out


# -- a cover somebody chose ----------------------------------------------

_PICTURE_HOSTS = ("shared.cloudflare.steamstatic.com", "cdn.cloudflare.steamstatic.com",
                  "store-images.s-microsoft.com")


def trusted(url):
    """Whether this is the address of a picture at one of the places covers come from. The
    dashboard fetches what a rule names, so a rule must not be able to name anything else."""
    try:
        parts = urllib.parse.urlsplit(url if isinstance(url, str) else "")
        host, port = parts.hostname or "", parts.port
    except ValueError:
        return False
    return (parts.scheme == "https" and port is None and not parts.username
            and (host in _PICTURE_HOSTS or host.endswith(".steamgriddb.com")))


def cover_key(url):
    """A short name for an address. The page only ever sees and sends this."""
    return hashlib.sha1(url.encode("utf-8")).hexdigest()[:16]


def _package_logo(install_dir):
    """The logo a Store/Xbox package ships with, as PNG bytes.

    Xbox titles have no exe of their own to take an icon from — the launch value is an
    AUMID — but every package carries its own tile artwork next to the manifest.
    """
    if not install_dir:
        return None
    root = winpath.native(install_dir)
    best, best_area = None, 0
    for folder in (root, os.path.join(root, "Content")):
        try:
            entries = os.listdir(folder)
        except OSError:
            continue
        for entry in entries:
            low = entry.lower()
            if not low.endswith(".png") or "logo" not in low:
                continue
            # Skip the high-contrast accessibility variants; they are flat silhouettes.
            if "contrast-" in low:
                continue
            path = os.path.join(folder, entry)
            try:
                with open(path, "rb") as fh:
                    head = fh.read(24)
                if head[:8] != b"\x89PNG\r\n\x1a\n":
                    continue
                width, height = struct.unpack(">II", head[16:24])
            except (OSError, struct.error):
                continue
            # Tile art is square-ish; a wide splash screen makes a poor centrepiece.
            if not height or not 0.7 <= width / height <= 1.4:
                continue
            if width * height > best_area:
                best_area, best = width * height, path

    if not best or best_area < 64 * 64:
        return None
    try:
        with open(best, "rb") as fh:
            return fh.read()
    except OSError:
        return None


# -- generated cover card ------------------------------------------------


def _dominant_color(png_bytes):
    """A representative colour for an icon: the most common vivid tone in it."""
    decoded = peicon.decode_png_rgba(png_bytes)
    if not decoded:
        return None
    _w, _h, rgba = decoded

    buckets = {}
    fallback = [0, 0, 0, 0]
    for i in range(0, len(rgba), 4):
        r, g, b, a = rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]
        if a < 128:
            continue
        fallback[0] += r
        fallback[1] += g
        fallback[2] += b
        fallback[3] += 1
        hi, lo = max(r, g, b), min(r, g, b)
        # Weight by how much colour a pixel actually carries, so a logo's accent wins
        # over the large flat black or white area around it.
        weight = 1 + (hi - lo) * 3
        if hi < 26 or lo > 235:
            weight = 1
        key = (r >> 4, g >> 4, b >> 4)
        slot = buckets.setdefault(key, [0, 0, 0, 0])
        slot[0] += r * weight
        slot[1] += g * weight
        slot[2] += b * weight
        slot[3] += weight

    if not fallback[3]:
        return None
    if buckets:
        best = max(buckets.values(), key=lambda s: s[3])
        return (best[0] // best[3], best[1] // best[3], best[2] // best[3])
    return (fallback[0] // fallback[3], fallback[1] // fallback[3],
            fallback[2] // fallback[3])


def _shade(rgb, factor, floor=0):
    return tuple(max(floor, min(255, int(c * factor))) for c in rgb)


def _normalize(rgb):
    """Pull a colour into a mid range so the card is neither black nor washed out.

    Plenty of icons are dominated by near-black or near-white — launcher icons and
    minimal logos especially — and shading those directly gives a flat grey card.
    """
    lum = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
    if lum < 1:
        return (58, 62, 74)  # a neutral slate, for a wholly black icon
    if lum < 70:
        return _shade(rgb, 70 / lum)
    if lum > 190:
        return _shade(rgb, 190 / lum)
    return rgb


def _card_svg(png_bytes):
    """A full-bleed 2:3 cover built around an icon, tinted to match it.

    Deliberately carries no title: the tile already prints the game's name underneath,
    and a wordmark here just says it twice.
    """
    rgb = _dominant_color(png_bytes)
    if rgb is None:
        return None
    rgb = _normalize(rgb)

    # Keep the ground dark enough that the white tile text stays readable.
    top = _shade(rgb, 0.55)
    bottom = _shade(rgb, 0.20)
    glow = _shade(rgb, 1.15, floor=40)

    icon = base64.b64encode(png_bytes).decode("ascii")

    return (
        # An explicit width/height matters: with only a viewBox the image has no
        # intrinsic size, and the tile's "is this a tiny icon?" test reads a bogus
        # naturalWidth and shrinks the card into the middle of its own tile.
        f'<svg xmlns="http://www.w3.org/2000/svg" '
        f'xmlns:xlink="http://www.w3.org/1999/xlink" '
        f'width="600" height="900" viewBox="0 0 600 900">'
        f'<defs>'
        f'<linearGradient id="g" x1="0" y1="0" x2="0" y2="1">'
        f'<stop offset="0%" stop-color="rgb{top}"/>'
        f'<stop offset="100%" stop-color="rgb{bottom}"/>'
        f'</linearGradient>'
        f'<radialGradient id="glow" cx="50%" cy="42%" r="52%">'
        f'<stop offset="0%" stop-color="rgb{glow}" stop-opacity=".55"/>'
        f'<stop offset="100%" stop-color="rgb{glow}" stop-opacity="0"/>'
        f'</radialGradient>'
        f'</defs>'
        f'<rect width="600" height="900" fill="url(#g)"/>'
        f'<rect width="600" height="900" fill="url(#glow)"/>'
        # Sits a little above centre so it stays clear of the tile's name overlay.
        f'<image x="110" y="188" width="380" height="380" '
        f'xlink:href="data:image/png;base64,{icon}"/>'
        f'</svg>'
    ).encode("utf-8")


# -- public --------------------------------------------------------------


def _wide_card_svg(name, image_path):
    """Letterbox a landscape banner onto a 2:3 card.

    Some titles only ever have a wide header — brand new releases, mostly. Cropping one
    into the tile keeps about a third of it, so band it across a tinted ground instead.
    The tint comes from the name rather than the image, since the banner is a JPEG and
    decoding it here would need a second decoder for no real gain.
    """
    try:
        with open(image_path, "rb") as fh:
            payload = fh.read()
    except OSError:
        return None
    if len(payload) < 2048:
        return None

    digest = hashlib.md5((name or "?").encode("utf-8")).hexdigest()
    hue = int(digest[:4], 16) % 360
    banner = base64.b64encode(payload).decode("ascii")
    mime = "png" if payload[:8] == b"\x89PNG\r\n\x1a\n" else "jpeg"

    # 460x215 is Steam's header shape; 600 wide keeps that ratio at 280 tall.
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" '
        f'xmlns:xlink="http://www.w3.org/1999/xlink" '
        f'width="600" height="900" viewBox="0 0 600 900">'
        f'<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">'
        f'<stop offset="0%" stop-color="hsl({hue},34%,30%)"/>'
        f'<stop offset="100%" stop-color="hsl({(hue + 40) % 360},38%,14%)"/>'
        f"</linearGradient></defs>"
        f'<rect width="600" height="900" fill="url(#g)"/>'
        f'<image x="0" y="310" width="600" height="280" '
        f'xlink:href="data:image/{mime};base64,{banner}"/>'
        f"</svg>"
    ).encode("utf-8")


def _write_card(png_bytes, dest):
    """Render a cover card from icon bytes. False when they could not be decoded."""
    if not png_bytes:
        return False
    svg = _card_svg(png_bytes)
    if not svg:
        return False
    with open(dest, "wb") as fh:
        fh.write(svg)
    return True


def _paths(game_id):
    safe = re.sub(r"[^A-Za-z0-9_.-]", "_", game_id)
    join = lambda ext: os.path.join(config.ART_DIR, safe + ext)  # noqa: E731
    return join(".jpg"), join(".png"), join(".card.svg"), join(".miss")


# -- what the art on disk was made from ----------------------------------

_SOURCES_JSON = os.path.join(config.DATA_DIR, "art_sources.json")
_RETRY = 7 * 86400
_sources_lock = threading.Lock()
_sources_cache = None


def _sources(game, cfg):
    """Everything a cover could come from, as one comparable string.

    When it changes there is something new to try: the match was corrected, Epic supplied
    art, or a SteamGridDB key was saved.
    """
    key = _sgdb_key(cfg)
    parts = (game.get("steam_appid"), game.get("art_url"), " ".join(game.get("covers") or []),
             game.get("art_override"), key)
    if game.get("cover_chosen"):   # only then, or every picture there is would count as outdated
        parts += (game["cover_chosen"]["url"],)
    return hashlib.md5(repr(parts).encode("utf-8")).hexdigest()[:10]


def _records():
    global _sources_cache
    if _sources_cache is None:
        loaded = config.read_json(_SOURCES_JSON, {})
        _sources_cache = loaded if isinstance(loaded, dict) else {}
    return _sources_cache


def _record(game, cfg):
    """Remember that everything available for this game has now been tried."""
    with _sources_lock:
        _records()[game["id"]] = {"tried": _sources(game, cfg), "t": int(time.time()),
                                  "appid": game.get("steam_appid")}
        config.write_json(_SOURCES_JSON, _records())


def _tried(game, cfg):
    """True when the current sources were tried recently and gave no cover."""
    with _sources_lock:
        record = _records().get(game["id"]) or {}
    return (record.get("tried") == _sources(game, cfg)
            and time.time() - (record.get("t") or 0) < _RETRY)


def _wrong_cover(game):
    """True when the saved cover belongs to an app this game is no longer matched to."""
    if not game.get("match"):
        return False   # its own appid, or Steam could not be asked: nothing to compare
    with _sources_lock:
        record = _records().get(game["id"])
    if record:
        was = record.get("appid")
    else:
        # Saved before records were kept, when a cover came from this name lookup.
        old = config.read_json(config.APPLIST_JSON, {})
        was = old.get(titles.key(game.get("found_name") or game["name"]))
    return bool(was) and was != game.get("steam_appid")


def forget(game_id):
    """Drop a game's saved art so the next request builds it again."""
    for path in _paths(game_id):
        try:
            os.remove(path)
        except OSError:
            pass
    with _sources_lock:
        if _records().pop(game_id, None):
            config.write_json(_SOURCES_JSON, _records())


# -- public --------------------------------------------------------------


def version(game, cfg):
    """What goes into the address of a game's art, without resolving anything.

    The browser asks again exactly when the answer may differ: the file changed, or there is a
    new source to try. It starts with "0-" when nothing is saved, which the server takes as
    "do not cache this". Called for every game on every /api/games, so it must never touch
    the network.
    """
    newest = 0
    for path in _paths(game["id"]):
        try:
            newest = max(newest, int(os.path.getmtime(path)))
        except OSError:
            pass
    return f"{newest}-{_sources(game, cfg)}"


def _find_cover(game, cfg, dest):
    """Path to a real portrait cover, downloading to `dest` if need be, or None."""
    chosen = game.get("cover_chosen")
    if chosen and _download(chosen["url"], dest):
        return dest
    appid = game.get("steam_appid")
    if appid:
        local = _local_steam_cover(cfg, appid)
        if local:
            return local

    # Epic's catalog carries real portrait store art, which is authoritative in a way a
    # match by name never is.
    urls = [game.get("art_url")] + (game.get("covers") or [])
    if appid:
        urls.append(_CDN.format(appid=appid))
    for url in urls:
        if url and _download(url, dest):
            return dest

    # SteamGridDB covers what Steam has no appid for at all.
    return dest if _steamgriddb_cover(game, cfg, dest) else None


def resolve(game, cfg):
    """Return (path, kind) for a game's art, or (None, 'placeholder')."""
    config.ensure_dirs()
    jpg, png, card, miss = _paths(game["id"])

    override = game.get("art_override")
    if override and os.path.exists(winpath.native(override)):
        return winpath.native(override), "cover"

    if _wrong_cover(game):
        forget(game["id"])
    if os.path.exists(jpg):
        return jpg, "cover"

    # A card or a placeholder is a stand-in, so it only holds until there is something new
    # to try.
    if _tried(game, cfg):
        if os.path.exists(card):
            return card, "card"
        if os.path.exists(miss):
            return None, "placeholder"

    cover = _find_cover(game, cfg, jpg)
    if cover and cover != jpg:
        return cover, "cover"   # Steam's own file, found again just as fast next time
    _record(game, cfg)
    if cover:
        return cover, "cover"
    if os.path.exists(card):
        return card, "card"

    # A landscape header is better letterboxed than lost.
    if game.get("steam_appid"):
        wide = _local_steam_wide(cfg, game["steam_appid"])
        if wide:
            svg = _wide_card_svg(game["name"], wide)
            if svg:
                with open(card, "wb") as fh:
                    fh.write(svg)
                return card, "card"

    # Build a cover from artwork the game already ships.
    # icon_path wins when set: a launcher-hosted app's exe is the launcher, so its icon
    # is the launcher's logo. The shortcut points at the app's own .ico instead.
    exe = game.get("icon_path") or game.get("exe_path")
    if exe and winpath.exists(exe) and _extract_icon(exe, png):
        try:
            with open(png, "rb") as fh:
                source = fh.read()
        except OSError:
            source = None
        if _write_card(source, card):
            return card, "card"
        if source:
            return png, "icon"  # the icon exists but would not decode; better than none

    # Store and Xbox packages have no exe to read, but do carry their own tile art.
    if _write_card(_package_logo(game.get("install_dir")), card):
        return card, "card"

    open(miss, "w").close()
    return None, "placeholder"


def placeholder_svg(name):
    """Deterministic lettered card, used when every lookup fails."""
    digest = hashlib.md5((name or "?").encode("utf-8")).hexdigest()
    hue = int(digest[:4], 16) % 360
    initials = "".join(w[0] for w in re.findall(r"[A-Za-z0-9]+", name or "?")[:2]).upper()
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" '
        f'width="600" height="900" viewBox="0 0 600 900">'
        f'<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">'
        f'<stop offset="0%" stop-color="hsl({hue},38%,32%)"/>'
        f'<stop offset="100%" stop-color="hsl({(hue + 40) % 360},42%,16%)"/>'
        f"</linearGradient></defs>"
        f'<rect width="600" height="900" fill="url(#g)"/>'
        f'<text x="300" y="470" font-family="Segoe UI,Arial,sans-serif" font-size="210" '
        f'font-weight="700" fill="rgba(255,255,255,.82)" text-anchor="middle">'
        f"{initials or '?'}</text></svg>"
    ).encode("utf-8")
