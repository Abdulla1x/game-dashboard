"""Covers to choose from: everything three places have for a name.

The page gets a list of offers and shows their small pictures. It never sees or sends an address,
only the key of an offer. `chosen` and `small` answer for keys handed out before and for nothing
else, so a request cannot make the dashboard fetch an address of its own.
"""

import threading
from concurrent.futures import ThreadPoolExecutor

import art
import msstore
import pictures
import storeinfo

_MOST = 3000   # offers that are remembered, which is dozens of searches

_lock = threading.Lock()
_offers = {}   # key -> {"from", "url", "small"}, oldest first


def _steam(game, cfg, name):
    found = []
    appid = game.get("steam_appid")
    if appid and name == game["name"]:
        found = [(appid, details) for details in storeinfo.items([appid]).values()]
    found += [hit for hit in storeinfo.games_named(name) if hit[0] != appid or not found]
    return [(d["title"], "Steam", d["covers"][0], d["covers"][-1]) for _, d in found if d.get("covers")]


def _store(game, cfg, name):
    return [(title, "Microsoft Store", url, small) for title, url, small in msstore.covers_named(name)]


def _grid(game, cfg, name):
    appid = game.get("steam_appid") if name == game["name"] else None
    return [(title, f"By {author}" if author else "SteamGridDB", url, small)
            for title, author, url, small in art.steamgriddb_offers(name, appid, cfg)]


_PLACES = (("steam", _steam), ("store", _store), ("steamgriddb", _grid))


def look(game, cfg, name):
    """{"offers": [{"key", "from", "title", "note"}], "problems": {place: why}}.

    A place that fails is named in `problems` and does not cost the others: "key" when there is
    none, "refused" when it is wrong, "unreachable" for everything else.
    """
    def ask(place):
        try:
            return place(game, cfg, name), None
        except art.KeyRefused:
            return [], "refused" if art._sgdb_key(cfg) else "key"
        except storeinfo.Unreachable as exc:
            print(f"[covers] {exc}")
        except (AttributeError, KeyError, TypeError, ValueError) as exc:   # not what they used to send
            print(f"[covers] {place.__name__}: {type(exc).__name__} {exc}")
        return [], "unreachable"

    with ThreadPoolExecutor(len(_PLACES)) as pool:
        answers = list(pool.map(ask, [place for _, place in _PLACES]))

    offers, problems = [], {}
    with _lock:
        for (place, _), (found, problem) in zip(_PLACES, answers):
            if problem:
                problems[place] = problem
            for title, note, url, small in found:
                key = art.cover_key(url)
                if not art.trusted(url) or not art.trusted(small) or any(o["key"] == key for o in offers):
                    continue
                offers.append({"key": key, "from": place, "title": title, "note": note})
                _offers.pop(key, None)   # so that it is the newest again
                _offers[key] = {"from": place, "url": url, "small": small}
        for key in list(_offers)[:-_MOST]:
            del _offers[key]
    return {"offers": offers, "problems": problems}


def _offer(key):
    with _lock:
        return _offers.get(key) if isinstance(key, str) else None


def chosen(key):
    """What a game's rule keeps about a chosen cover, or None for an unknown key."""
    offer = _offer(key)
    return offer and {"from": offer["from"], "url": offer["url"]}


def small(key):
    """The small picture of an offer, or None. Raises storeinfo.Unreachable."""
    offer = _offer(key)
    payload = offer and storeinfo.download(offer["small"])
    return payload if payload and pictures.sniff(payload) else None
