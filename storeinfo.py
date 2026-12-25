"""What Steam knows about a game: which app it is, its title, cover and tags.

Neither route needs a key. Search turns a name into an appid. `GetItems` then describes
fifty apps in one request, including ones withdrawn from sale, and is the only place that
gives the cover address of a newer game: those carry a hash that cannot be guessed.

Every answer is cached. A failed request is never cached and never replaces an answer we
already have, because it says nothing about the game.
"""

import http.client
import json
import os
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import config
import titles

MATCHES_JSON = os.path.join(config.DATA_DIR, "steam_matches.json")
ITEMS_JSON = os.path.join(config.DATA_DIR, "steam_items.json")

# Steam's community search is targeted and applies its own fuzzy matching. The store
# search is a second opinion for when that finds nothing usable.
_SEARCH = "https://steamcommunity.com/actions/SearchApps/{term}"
_STORE_SEARCH = "https://store.steampowered.com/api/storesearch/?term={term}&cc=us&l=en"
_ITEMS = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json={query}"
_TAGS = "https://api.steampowered.com/IStoreService/GetTagList/v1/?language=english"
ASSETS = "https://shared.cloudflare.steamstatic.com/store_item_assets/"

_UA = {"User-Agent": "Mozilla/5.0 (compatible; game-dashboard/1.0)"}
_BATCH = 50
_REFRESH = 30 * 86400   # tags drift, and a game missing from Steam may arrive later
_WORKERS = 4
_BUDGET = 60.0          # seconds of searching per scan; the rest waits for the next one

_MAX_PICTURE = 20 << 20

_lock = threading.Lock()
_tag_names = {}


class Unreachable(OSError):
    """No answer, which says nothing about whether the thing exists."""


def download(url, timeout=25, least=1024):
    """The bytes at `url`, or None when the server says there is nothing there. Fewer than
    `least` are nothing either: that is an error page or a blank picture."""
    try:
        req = urllib.request.Request(url, headers=_UA)
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            payload = resp.read(_MAX_PICTURE + 1)
    except urllib.error.HTTPError as exc:
        if exc.code in (403, 404, 410):
            return None
        raise Unreachable(f"{exc.code} for {url[:70]}")
    except (urllib.error.URLError, http.client.HTTPException, OSError) as exc:
        raise Unreachable(f"{exc} for {url[:70]}")
    return payload if least <= len(payload) <= _MAX_PICTURE else None


def fetch_json(url, timeout=15):
    """Parsed JSON, or None when the request failed."""
    try:
        req = urllib.request.Request(url, headers=_UA)
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.load(resp)
    except (urllib.error.URLError, OSError, ValueError) as exc:
        print(f"[steam] request failed ({exc}) for {url[:70]}")
        return None


def _read(path):
    data = config.read_json(path, {})
    return data if isinstance(data, dict) else {}


def fresh(entry):
    return isinstance(entry, dict) and time.time() - (entry.get("t") or 0) < _REFRESH


# -- app details ---------------------------------------------------------


def _described(entry):
    """True for a fresh answer that has every field used today. Older ones lack `heroes`."""
    return fresh(entry) and ("title" not in entry or "heroes" in entry)


def _describe(item, tag_names):
    assets = item.get("assets") or {}
    template = assets.get("asset_url_format") or ""

    def addresses(*names):
        return [ASSETS + template.replace("${FILENAME}", assets[name])
                for name in names if template and assets.get(name)]
    return {
        "title": titles.clean(item.get("name")),
        "game": item.get("type") == 0,
        "covers": addresses("library_capsule_2x", "library_capsule"),
        "heroes": addresses("library_hero_2x", "library_hero"),
        "tags": [tag_names[t] for t in item.get("tagids") or [] if t in tag_names],
        "t": int(time.time()),
    }


def _tags():
    """{tag id: name}, asked for once per run."""
    if not _tag_names:
        listed = fetch_json(_TAGS) or {}
        for tag in (listed.get("response") or {}).get("tags") or []:
            _tag_names[tag.get("tagid")] = tag.get("name")
    return _tag_names


def items(appids):
    """{appid: details} for as many of `appids` as Steam describes."""
    wanted = sorted({int(a) for a in appids if a})
    cache = _read(ITEMS_JSON)
    missing = [a for a in wanted if not _described(cache.get(str(a)))]

    if missing:
        tag_names = _tags()
        found = {}
        # Without the tag names every game would be cached for a month with no groups.
        for start in range(0, len(missing) if tag_names else 0, _BATCH):
            batch = missing[start:start + _BATCH]
            query = {
                "ids": [{"appid": a} for a in batch],
                "context": {"language": "english", "country_code": "US"},
                "data_request": {"include_assets": True, "include_tag_count": 20},
            }
            data = fetch_json(_ITEMS.format(query=urllib.parse.quote(json.dumps(query))))
            if data is None:
                continue
            found.update({str(a): {"t": int(time.time())} for a in batch})
            for item in (data.get("response") or {}).get("store_items") or []:
                if item.get("appid") and item.get("name"):
                    found[str(item["appid"])] = _describe(item, tag_names)
        if found:
            with _lock:
                cache = {**_read(ITEMS_JSON), **found}
                config.write_json(ITEMS_JSON, cache)

    return {a: cache[str(a)] for a in wanted if (cache.get(str(a)) or {}).get("title")}


# -- name to app ---------------------------------------------------------


def _results(term):
    """[(title, appid)] from both searches, or None when neither could be reached."""
    quoted = urllib.parse.quote(term, safe="")
    first = fetch_json(_SEARCH.format(term=quoted))
    out = [(r.get("name"), r.get("appid")) for r in first or [] if isinstance(r, dict)]
    if any(titles.compare(term, name or "") == titles.EXACT for name, _ in out):
        return out
    second = fetch_json(_STORE_SEARCH.format(term=quoted))
    if first is None and second is None:
        return None
    return out + [(i.get("name"), i.get("id")) for i in (second or {}).get("items") or []
                  if isinstance(i, dict)]


def games_named(name, most=8):
    """[(appid, details)] of games Steam finds for a name, the closest first, for somebody to
    choose from. Unlike `match` it does not judge whether they are the right game."""
    found = {}
    for term in dict.fromkeys([name] + titles.search_terms(name)):
        results = _results(term)
        if results is None:
            raise Unreachable("Steam's search")
        for title, appid in results:
            if title and appid:
                found.setdefault(int(appid), titles.closeness(name, title))
    best = sorted(found, key=found.get, reverse=True)[:4 * most]
    details = items(best)
    return [(a, details[a]) for a in best if (details.get(a) or {}).get("game")][:most]


def _search(name):
    """{"appid", "level"}, appid 0 for no match, or None when Steam was unreachable."""
    best = None
    for term in titles.search_terms(name):
        found = _results(term)
        if found is None:
            return None
        hits = []
        for title, appid in found:
            level = titles.compare(name, title or "")
            if level and appid:
                hits.append((level == titles.EXACT, titles.closeness(name, title), int(appid)))
        # Search mixes in soundtracks and add-ons, whose art is not the game's.
        details = items([h[2] for h in hits]) if hits else {}
        hits = [h for h in hits if (details.get(h[2]) or {}).get("game")]
        if hits:
            top = max(hits)
            best = max(best, top) if best else top
            if best[0]:
                break
    if not best:
        return {"appid": 0, "level": None}
    return {"appid": best[2], "level": titles.EXACT if best[0] else titles.LIKELY}


def match(wanted):
    """{name: {"appid", "level"}} for (name, exe_name) pairs, searching where needed.

    appid 0 means Steam was asked and has no such game. A name that could not be looked up
    is left out, so the two are never confused.
    """
    cache = _read(MATCHES_JSON)
    todo = {}
    for name, exe in wanted:
        if titles.key(name) and not fresh(cache.get(titles.key(name))):
            todo.setdefault(titles.key(name), (name, exe))

    deadline = time.monotonic() + _BUDGET

    def look_up(entry):
        name, exe = entry
        if time.monotonic() > deadline:
            return None
        found = _search(name)
        other = titles.from_exe(name, exe) if found and not found["appid"] else None
        return (_search(other) or found) if other else found

    if todo:
        print(f"[steam] looking up {len(todo)} name(s)")
        with ThreadPoolExecutor(_WORKERS) as pool:
            answers = dict(zip(todo, pool.map(look_up, todo.values())))
        found = {k: dict(v, t=int(time.time())) for k, v in answers.items() if v}
        with _lock:
            cache = {**_read(MATCHES_JSON), **found}
            config.write_json(MATCHES_JSON, cache)

    return {name: cache[titles.key(name)] for name, _ in wanted
            if "appid" in (cache.get(titles.key(name)) or {})}
