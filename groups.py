"""Groups by what you feel like playing, worked out from Steam's store tags.

Steam returns a game's tags strongest first. Each group lists the tags that suggest it and
how far down that list to look: "Building" in fourth place says something about a game,
"Co-op" in fourteenth does not.

On top of these moods come the groups people make themselves. All of them are stored as plain
names in data/overrides.json: the list of groups under "groups", and what was chosen for one
game in that game's rule. A group with "rules" fills itself. Which games fit is worked out by the
page (web/rules.js); here the rules are only checked and kept. ARCHITECTURE.md, "Groups and
favourites", says what has to stay true.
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

# What a group can fill itself by, and the answers there are. "groups" is a list of names. A game
# has to fit every rule, so a group without any stays empty.
STATUSES = ("want", "playing", "finished", "dropped")
RULES = {"hours": ("none", "under2", "to20", "over20"), "last": ("month", "long", "never"),
         "size": ("under5", "to50", "over50"), "status": STATUSES}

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
    a number that stays the same whatever happens to the other groups, and "rules" when it
    fills itself.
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
        group = {"name": name, "mood": mood, "colour": None, "hidden": entry.get("hidden") is True,
                 "rules": None}
        if mood:
            moods.add(mood)
        elif isinstance(entry.get("colour"), int) and entry["colour"] >= 0:
            group["colour"] = entry["colour"]
        if not mood and isinstance(entry.get("rules"), dict):
            # A mistake in the groups must not turn into "any group".
            known = _known(entry["rules"])
            group["rules"] = {k: [] if k == "groups" and v is None else v
                              for k, v in known.items() if k == "groups" or v is not None}
        out.append(group)
    for group in out:
        if not group["mood"] and group["colour"] is None:
            group["colour"] = _free_colour(out)
    for mood in NAMES:
        if mood not in moods:
            name = mood if key(mood) not in names else f"{mood} (automatic)"
            out.append({"name": name, "mood": mood, "colour": None, "hidden": False, "rules": None})
    _repair_sources(out)
    return out


def _known(rules):
    """The rules in their order, None for an answer that does not exist."""
    out = {}
    if "groups" in rules:
        names = rules["groups"]
        good = isinstance(names, list) and all(isinstance(n, str) for n in names)
        out["groups"] = list(dict.fromkeys(names)) if good else None
    for kind, answers in RULES.items():
        if kind in rules:
            out[kind] = rules[kind] if rules[kind] in answers else None
    return out


def _repair_sources(listed):
    """Leave out groups that are gone, and what would make a group depend on itself. An empty
    list stays: a group whose sources are gone fits nothing, and must not suddenly take all."""
    by_name = {g["name"]: g for g in listed}
    for group in listed:
        if group["rules"] and "groups" in group["rules"]:
            wanted, group["rules"]["groups"] = group["rules"]["groups"], []
            group["rules"]["groups"] = [
                n for n in wanted if n in by_name and not _leads_to(by_name, n, group["name"])]


def _leads_to(by_name, start, goal):
    """Whether `start` is `goal`, or takes games from it, directly or through others."""
    seen, left = set(), [start]
    while left:
        name = left.pop()
        if name == goal:
            return True
        if name in seen or name not in by_name:
            continue
        seen.add(name)
        left += (by_name[name]["rules"] or {}).get("groups") or []
    return False


def _free_colour(listed):
    used = {g["colour"] for g in listed}
    return next(n for n in range(len(listed) + 1) if n not in used)


def _save(overrides, listed):
    overrides["groups"] = [
        {"name": g["name"],
         **({"mood": g["mood"]} if g["mood"] and g["mood"] != g["name"] else {}),
         **({"colour": g["colour"]} if not g["mood"] else {}),
         **({"hidden": True} if g["hidden"] else {}),
         **({"rules": g["rules"]} if g["rules"] is not None else {})}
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


def make(overrides, name, rules=None):
    """Add a group at the end, one that fills itself when there are rules. Returns its name."""
    listed = settle(overrides.get("groups"))
    name = _checked(name, listed)
    group = {"name": name, "mood": None, "colour": _free_colour(listed), "hidden": False,
             "rules": None}
    listed.append(group)
    if rules is not None:
        group["rules"] = _checked_rules(rules, listed, group)
    _save(overrides, listed)
    return name


def _checked_rules(rules, listed, group):
    """Rules that can be used for this group, or Refused."""
    if not isinstance(rules, dict) or set(rules) - set(RULES) - {"groups"}:
        raise Refused("Those rules do not exist.")
    known = _known(rules)
    if None in known.values():
        raise Refused("One of those rules has an answer that does not exist.")
    by_name = {g["name"]: g for g in listed}
    for name in known.get("groups", []):
        _find(listed, name)
        if _leads_to(by_name, name, group["name"]):
            raise Refused(f"{name} takes its games from this group, so it cannot be the other way "
                          "round too.")
    return known


def set_rules(overrides, name, rules):
    """Let a group fill itself. What was added or taken out by hand stays that way."""
    listed = settle(overrides.get("groups"))
    group = _find(listed, name)
    if group["mood"]:
        raise Refused("This group fills itself from Steam already.")
    group["rules"] = _checked_rules(rules, listed, group)
    _save(overrides, listed)


def _filling(overrides, name):
    listed = settle(overrides.get("groups"))
    group = _find(listed, name)
    if group["rules"] is None:
        raise Refused("This group does not fill itself.")
    return listed, group


def stop(overrides, name, keep):
    """Make it an ordinary group again, with the games of these ids in it."""
    listed, group = _filling(overrides, name)
    group["rules"] = None
    _save(overrides, listed)
    for game_id in keep:
        if not isinstance(overrides.get(game_id), dict):
            overrides[game_id] = {}
        rule = overrides[game_id]
        rule["own_groups"] = list(dict.fromkeys(_texts(rule.get("own_groups")) + [name]))
    _in_every_rule(overrides, lambda names: [n for n in names if n != name], ("left_out",))


def forget(overrides, name):
    """Take back everything that was added or taken out by hand. Only the rules count then."""
    _filling(overrides, name)   # any other group would lose all its games
    _in_every_rule(overrides, lambda names: [n for n in names if n != name],
                   ("own_groups", "left_out"))


def rename(overrides, old, new):
    """Give a group another name, also in every game's rule. Returns the new name."""
    listed = settle(overrides.get("groups"))
    group = _find(listed, old)
    new = _checked(new, listed, group)
    group["name"] = new
    _in_other_groups(listed, lambda names: [new if n == old else n for n in names])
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
    _in_other_groups(listed, lambda names: [n for n in names if n != name])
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


def _in_other_groups(listed, change):
    """Apply `change` to the groups that groups take their games from."""
    for group in listed:
        if group["rules"] and "groups" in group["rules"]:
            group["rules"]["groups"] = change(group["rules"]["groups"])


def _in_every_rule(overrides, change, fields=("groups", "own_groups", "left_out")):
    """Apply `change` to the group names of every game, also of games that are not here now."""
    for game_id, rule in list(overrides.items()):
        if not isinstance(rule, dict):
            continue
        for field in fields:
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


def left_out(rule, listed):
    """The groups that fill themselves and must not have this game, whatever their rules say."""
    filling = {g["name"] for g in listed if g["rules"] is not None}
    return [n for n in dict.fromkeys(_texts(rule.get("left_out"))) if n in filling]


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
    """Put a game in some groups and take it out of others.

    A group that fills itself would put a game back, so taking one out is remembered too, also
    when it does not fit at the moment.
    """
    kept = [n for n in left_out(rule, listed) if n not in add]
    kept += [n for n in dict.fromkeys(remove) if n not in kept and any(
        g["name"] == n and g["rules"] is not None for g in listed)]
    if kept or "left_out" in rule:
        rule["left_out"] = kept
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
    for field in ("own_groups", "left_out"):
        if not rule.get(field):
            rule.pop(field, None)
    if not rule:
        overrides.pop(game_id)
