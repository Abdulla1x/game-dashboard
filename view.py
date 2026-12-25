"""How the new page looks and sounds: what is chosen on its Settings screen.

Kept in data/view.json rather than in the browser, so clearing the browser loses nothing. Not
in config.json, because that holds the keys, and saving it starts a scan.

Sizes are remembered for each screen, by its width in real pixels: a TV and a monitor on the
same PC rarely want the same.
"""

import os
import re
import threading

import config

VIEW_JSON = os.path.join(config.DATA_DIR, "view.json")

# The first answer is what counts when nothing was chosen, and is not saved.
SCREEN = {"view": ("auto", "desk", "couch"), "tiles": ("normal", "small", "large"),
          "text": ("normal", "large")}
HINTS = ("auto", "xbox", "playstation", "plain")
THEMES = ("midnight", "forest", "ember", "ocean", "black")   # the colours are in web/style.css
MOST_SCREENS = 40

_lock = threading.Lock()


class Refused(ValueError):
    """A choice that cannot be saved."""


def _read():
    saved = config.read_json(VIEW_JSON, None)
    return saved if isinstance(saved, dict) else None


def load():
    """What the page asks for when it opens. `saved` is false until something was kept here."""
    saved = _read()
    return {"saved": saved is not None, "view": saved or {}}


def _check(name, value):
    if name == "sound":
        good = isinstance(value, bool)
    elif name == "volume":
        good = isinstance(value, int) and not isinstance(value, bool) and 10 <= value <= 100
    elif name == "hints":
        good = value in HINTS
    elif name == "theme":
        good = value in THEMES
    elif name == "pickFrom":   # a group's name, or one of the page's own lists
        good = isinstance(value, str) and 0 < len(value) <= 60
    else:
        raise Refused(f"unknown setting: {name}")
    if not good:
        raise Refused(f"{name} cannot be {value!r}")
    return value


def _check_screens(screens):
    if not isinstance(screens, dict):
        raise Refused("screens must be an object")
    for width, chosen in screens.items():
        if not re.fullmatch(r"[1-9]\d{2,4}", width) or not isinstance(chosen, dict):
            raise Refused("a screen is its width and what was chosen for it")
        for name, value in chosen.items():
            if name not in SCREEN or value not in SCREEN[name]:
                raise Refused(f"{name} cannot be {value!r}")


def change(changes):
    """Merge what changed into what is saved, so two open windows do not undo each other."""
    if not isinstance(changes, dict):
        raise Refused("expected an object")
    screens = changes.get("screens", {})
    _check_screens(screens)
    others = {k: _check(k, v) for k, v in changes.items() if k != "screens"}
    with _lock:
        saved = _read() or {}
        saved.update(others)
        kept = saved.get("screens") if isinstance(saved.get("screens"), dict) else {}
        for width, chosen in screens.items():
            before = kept.get(width) if isinstance(kept.get(width), dict) else {}
            now = {k: v for k, v in {**before, **chosen}.items()
                   if k in SCREEN and v != SCREEN[k][0]}
            kept.pop(width, None)
            if now:
                kept[width] = now
        if len(kept) > MOST_SCREENS:
            raise Refused("too many screens")
        saved["screens"] = kept
        config.write_json(VIEW_JSON, saved)
        return saved
