"""Groups by what you feel like playing, worked out from Steam's store tags.

Steam returns a game's tags strongest first. Each group lists the tags that suggest it and
how far down that list to look: "Building" in fourth place says something about a game,
"Co-op" in fourteenth does not.

On top of these moods come the groups people make themselves. All of them are stored as plain
names in data/overrides.json: the list of groups under "groups", and what was chosen for one
game in that game's rule. ARCHITECTURE.md, "Groups and favourites", says what has to stay true.
"""

import unicodedata

MAX_PER_GAME = 2   # automatic ones; by hand a game can be in any number

_RULES = [
    ("Story", 12, ("Story Rich", "Choices Matter", "Cinematic")),
    ("Competitive", 10, ("Competitive", "eSports", "PvP", "MOBA", "Hero Shooter",
                         "Battle Royale")),
    ("Friendslop", 5, ("Party Game", "Party", "Social Deduction", "Online Co-Op", "Co-op")),
    ("Racing & driving", 4, ("Racing", "Driving", "Automobile Sim")),
    ("Chill & building", 8, ("Relaxing", "Cozy", "Farming Sim", "Life Sim", "Management",
                             "City Builder", "Building")),
    ("Survival", 6, ("Survival", "Open World Survival Craft", "Survival Horror")),
    ("Souls games", 6, ("Souls-like",)),
    ("Rhythm & aim", 12, ("Rhythm", "Software Training", "Score Attack")),
]

# "Multiplayer" has no rule of its own: Steam puts that tag on nearly everything with an
# online mode. It is for games you mostly play online that fit nothing more specific.
MULTIPLAYER = "Multiplayer"

NAMES = [name for name, _, _ in _RULES]
NAMES.insert(NAMES.index("Friendslop"), MULTIPLAYER)


def for_tags(tags):
    """Up to MAX_PER_GAME group names, the one with the strongest tag first."""
    hits = []
    for name, depth, wanted in _RULES:
        places = [i for i, tag in enumerate(tags[:depth]) if tag in wanted]
        if places:
            hits.append((places[0], name))
    if not hits and "Open World" in tags[:3]:
        return ["Story"]  # the big single-player worlds, when nothing else claims them
    if not hits and MULTIPLAYER in tags[:5]:
        return [MULTIPLAYER]
    return [name for _, name in sorted(hits)[:MAX_PER_GAME]]


# -- the list of groups --------------------------------------------------

LONGEST_NAME = 40

# Names the page uses for its own things.
_RESERVED = {"all", "allgames", "allgroups", "favourites", "favorites", "pick", "pickforme"}


class Refused(ValueError):
    """Something about a group that cannot be saved. The text is shown to the user."""


def key(name):
    """What two names are compared by: no capitals, accents, spaces or punctuation."""
    plain = unicodedata.normalize("NFKD", name.casefold())
    return "".join(c for c in plain if c.isalnum()) or name.casefold()


def settle(saved):
    """Every group in order, from the saved list, which may be missing or hand-edited.

    A mood that is not listed is added at the end, so nothing saved means the nine moods.
    A mood keeps its "mood" when it is renamed. A group somebody made has a "colour" instead,
    a number that stays the same whatever happens to the other groups.
    """
    entries = [e for e in (saved if isinstance(saved, list) else [])
               if isinstance(e, dict) and isinstance(e.get("name"), str) and e["name"].strip()]
    renamed = {e.get("mood") for e in entries}
    out, names, moods = [], set(), set()
    for entry in entries:
        name, mood = entry["name"], entry.get("mood")
        if mood not in NAMES:
            own = "colour" in entry or name not in NAMES or name in renamed
            mood = None if own else name
        if key(name) in names or mood in moods:
            continue
        names.add(key(name))
        group = {"name": name, "mood": mood, "colour": None, "hidden": entry.get("hidden") is True}
        if mood:
            moods.add(mood)
        elif isinstance(entry.get("colour"), int) and entry["colour"] >= 0:
            group["colour"] = entry["colour"]
        out.append(group)
    for group in out:
        if not group["mood"] and group["colour"] is None:
            group["colour"] = _free_colour(out)
    for mood in NAMES:
        if mood not in moods:
            name = mood if key(mood) not in names else f"{mood} (automatic)"
            out.append({"name": name, "mood": mood, "colour": None, "hidden": False})
    return out


def _free_colour(listed):
    used = {g["colour"] for g in listed}
    return next(n for n in range(len(listed) + 1) if n not in used)


def _save(overrides, listed):
    overrides["groups"] = [
        {"name": g["name"],
         **({"mood": g["mood"]} if g["mood"] and g["mood"] != g["name"] else {}),
         **({"colour": g["colour"]} if not g["mood"] else {}),
         **({"hidden": True} if g["hidden"] else {})}
        for g in listed]


def _find(listed, name):
    for group in listed:
        if group["name"] == name:
            return group
    raise Refused("That group does not exist any more.")


def _checked(name, listed, but=None):
    """A name that can be used, or Refused. `but` is the group that may already have it."""
    if not isinstance(name, str):
        raise Refused("A group needs a name.")
    name = " ".join(name.split())
    if not name:
        raise Refused("Type a name first.")
    if len(name) > LONGEST_NAME:
        raise Refused(f"A name can have {LONGEST_NAME} characters at most.")
    if any(unicodedata.category(c) in ("Cc", "Cs") for c in name):
        raise Refused("That name has a character that cannot be used.")
    if key(name) in _RESERVED:
        raise Refused("The dashboard already uses that name. Pick another one.")
    if any(g is not but and key(g["name"]) == key(name) for g in listed):
        raise Refused("You already have a group with that name.")
    return name


def make(overrides, name):
    """Add a group at the end. Returns its name."""
    listed = settle(overrides.get("groups"))
    name = _checked(name, listed)
    listed.append({"name": name, "mood": None, "colour": _free_colour(listed), "hidden": False})
    _save(overrides, listed)
    return name


def rename(overrides, old, new):
    """Give a group another name, also in every game's rule. Returns the new name."""
    listed = settle(overrides.get("groups"))
    group = _find(listed, old)
    new = _checked(new, listed, group)
    group["name"] = new
    _save(overrides, listed)
    _in_every_rule(overrides, lambda names: [new if n == old else n for n in names])
    return new


def delete(overrides, name):
    """Remove a group somebody made. Its games stay where they are."""
    listed = settle(overrides.get("groups"))
    group = _find(listed, name)
    if group["mood"]:
        raise Refused("This group fills itself, so it can only be hidden.")
    listed.remove(group)
    _save(overrides, listed)
    _in_every_rule(overrides, lambda names: [n for n in names if n != name])


def hide(overrides, name, hidden):
    listed = settle(overrides.get("groups"))
    _find(listed, name)["hidden"] = bool(hidden)
    _save(overrides, listed)


def order(overrides, names):
    """Put the groups in this order. Any that are not named keep theirs, at the end."""
    listed = settle(overrides.get("groups"))
    if not isinstance(names, list) or not all(isinstance(n, str) for n in names):
        raise Refused("The order must be a list of names.")
    place = {name: i for i, name in enumerate(names)}
    listed.sort(key=lambda g: place.get(g["name"], len(place)))
    _save(overrides, listed)


def _in_every_rule(overrides, change):
    """Apply `change` to the group names of every game, also of games that are not here now."""
    for game_id, rule in list(overrides.items()):
        if not isinstance(rule, dict):
            continue
        for field in ("groups", "own_groups"):
            if isinstance(rule.get(field), list):
                rule[field] = change(rule[field])
        tidy(overrides, game_id)


# -- the groups of one game ----------------------------------------------


def resolve(rule, moods, listed):
    """The names of a game's groups: chosen moods or else the automatic ones, then own groups."""
    named = {g["mood"]: g["name"] for g in listed if g["mood"]}
    names = {g["name"] for g in listed}
    return list(dict.fromkeys(_moods_of(rule, moods, named, names) + [
        n for n in _texts(rule.get("own_groups")) if n in names]))


def _texts(value):
    return [v for v in value if isinstance(v, str)] if isinstance(value, list) else []


def _moods_of(rule, moods, named, names):
    if not isinstance(rule.get("groups"), list):
        return [named[m] for m in moods if m in named]
    # A hand-written rule may still use a mood's first name after it was renamed.
    return [n if n in names else named.get(n, n) for n in _texts(rule["groups"])]


def put(rule, moods, listed, chosen):
    """Save that a game is in exactly the `chosen` groups. An unchanged automatic choice stays
    automatic, so that it keeps following Steam's tags."""
    named = {g["mood"]: g["name"] for g in listed if g["mood"]}
    own = {g["name"] for g in listed if not g["mood"]}
    of_moods = [n for n in chosen if n not in own]
    if "groups" in rule or of_moods != [named[m] for m in moods if m in named]:
        rule["groups"] = of_moods
    rule["own_groups"] = [n for n in chosen if n in own]


def change(rule, moods, listed, add=(), remove=()):
    """Put a game in some groups and take it out of others."""
    before = resolve(rule, moods, listed)
    after = [n for n in before if n not in remove] + [n for n in add if n not in before]
    if after == before:
        return
    put(rule, moods, listed, after)
    # Ticked and unticked again is no choice at all.
    named = {g["mood"]: g["name"] for g in listed if g["mood"]}
    if sorted(rule.get("groups") or []) == sorted(named[m] for m in moods if m in named):
        rule.pop("groups", None)


def tidy(overrides, game_id):
    """Drop what says nothing. An empty "groups" does say something: none of the moods."""
    rule = overrides.get(game_id)
    if not isinstance(rule, dict):
        return
    if not rule.get("own_groups"):
        rule.pop("own_groups", None)
    if not rule:
        overrides.pop(game_id)
