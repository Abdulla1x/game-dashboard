"""Run every scanner, merge, apply overrides, write data/library.json."""

import argparse
import os
import re
import sys
import time

import art
import config
import exefind
import groups
import storeinfo
import titles
import winpath
from scanners import (epic, folders, owned_epic, owned_steam, riot, shortcuts,
                      steam, xbox)

# shortcuts runs last: it only fills gaps the others left.
SCANNERS = [
    ("steam", steam),
    ("epic", epic),
    ("xbox", xbox),
    ("riot", riot),
    ("folders", folders),
]

# Owned-but-not-installed libraries. These run after everything on disk has been claimed,
# so an owned record can never displace the installed copy of the same game.
OWNED_SCANNERS = [
    ("owned-steam", owned_steam),
    ("owned-epic", owned_epic),
]


# Raised when records gain fields the UI needs, so a library saved by an older version is
# scanned again instead of being shown half empty.
SCHEMA = 5


def collect(cfg, verbose=False):
    games, claimed_dirs, claimed_exes = [], [], set()

    def claim(record):
        if record.get("install_dir"):
            claimed_dirs.append(record["install_dir"].lower().rstrip("\\"))
        if record.get("exe_path"):
            claimed_exes.add(record["exe_path"].lower())

    for label, module in SCANNERS:
        start = time.time()
        try:
            found = module.scan(cfg)
        except Exception as exc:  # one broken source must not kill the scan
            print(f"[scan] {label} failed: {exc}")
            found = []
        kept = []
        for record in found:
            if _is_duplicate(record, claimed_dirs, claimed_exes):
                if verbose:
                    print(f"[scan]   dedup {record['name']} ({label})")
                continue
            claim(record)
            kept.append(record)
        games.extend(kept)
        print(f"[scan] {label:9s} {len(kept):3d} games  ({time.time() - start:.1f}s)")

    start = time.time()
    appids = {g["steam_appid"] for g in games if g.get("steam_appid")}
    try:
        found = shortcuts.scan(cfg, claimed_paths=claimed_exes, claimed_appids=appids)
    except Exception as exc:
        print(f"[scan] shortcuts failed: {exc}")
        found = []
    kept = [r for r in found if not _is_duplicate(r, claimed_dirs, claimed_exes)]
    for record in kept:
        claim(record)
    games.extend(kept)
    print(f"[scan] {'shortcuts':9s} {len(kept):3d} games  ({time.time() - start:.1f}s)")

    # Everything found so far is on disk.
    for record in games:
        record.setdefault("installed", True)

    games.extend(_collect_owned(cfg, games, verbose))
    return games


def _collect_owned(cfg, installed, verbose):
    """Owned-library records for games that are not already installed."""
    if not cfg.get("include_owned", True):
        return []

    claimed_appids = {g["steam_appid"] for g in installed if g.get("steam_appid")}
    claimed_ids = {g["id"].lower() for g in installed}
    claimed_names = {_NAME_KEY.sub("", g["name"].lower()) for g in installed}

    out = []
    for label, module in OWNED_SCANNERS:
        start = time.time()
        try:
            found = module.scan(cfg)
        except Exception as exc:  # an owned library is a bonus, never a hard failure
            print(f"[scan] {label} failed: {exc}")
            found = []

        kept = []
        for record in found:
            record["installed"] = False
            name_key = _NAME_KEY.sub("", record["name"].lower())
            appid = record.get("steam_appid")
            if (appid and appid in claimed_appids) or \
               record["id"].lower() in claimed_ids or name_key in claimed_names:
                if verbose:
                    print(f"[scan]   owned-dedup {record['name']} ({label})")
                continue
            claimed_ids.add(record["id"].lower())
            claimed_names.add(name_key)
            if appid:
                claimed_appids.add(appid)
            kept.append(record)

        out.extend(kept)
        print(f"[scan] {label:9s} {len(kept):3d} games  ({time.time() - start:.1f}s)")
    return out


def _is_duplicate(record, claimed_dirs, claimed_exes):
    exe = (record.get("exe_path") or "").lower()
    if exe and exe in claimed_exes:
        return True
    install = (record.get("install_dir") or "").lower().rstrip("\\")
    if not install:
        return False

    # Containment has to be checked both ways. A launcher's install dir can sit *below*
    # the folder a directory scan finds: Epic installs Among Us to E:\Games\AmongUs\AmongUs,
    # while the folder scanner sees E:\Games\AmongUs. Without the second test the same
    # game is listed twice, once with a good launcher URL and once as a raw exe.
    deep_enough = install.count("\\") >= 2  # never let a drive root swallow the library
    for other in claimed_dirs:
        if install == other or install.startswith(other + "\\"):
            return True
        if deep_enough and other.startswith(install + "\\"):
            return True
    return False


# Lower wins when the same game turns up from two sources. A launcher-backed record
# always beats a bare folder: it carries proper metadata and starts the game the way the
# game expects — a launcher's own install beats a stale copy of the same game sitting in
# a scanned folder, which is common after moving a library between drives.
_SOURCE_RANK = {"steam": 0, "epic": 1, "xbox": 2, "riot": 3, "manual": 4,
                "shortcut": 5, "folder": 6}

_NAME_KEY = re.compile(r"[^a-z0-9]+")


def _merge_rank(game):
    """Sort key for picking a winner: on disk first, then by source quality."""
    return (not game.get("installed", True),
            _SOURCE_RANK.get(game["source"], 9))


def dedupe_by_name(games, verbose=False):
    """Collapse records that are plainly the same game seen from two sources."""
    best = {}
    for game in games:
        key = _NAME_KEY.sub("", game["name"].lower())
        if not key:
            key = game["id"]
        current = best.get(key)
        if current is None:
            best[key] = game
            continue
        # A game you have on disk always wins over the same title merely owned.
        if _merge_rank(game) < _merge_rank(current):
            best[key] = game
            loser = current
        else:
            loser = game
        # Two folders of the same name are more likely two things than one, so losing one
        # is always worth a line in the log.
        if verbose or loser["source"] == best[key]["source"] == "folder":
            print(f"[scan]   name-dedup {loser['name']} ({loser['source']}) "
                  f"-> kept {best[key]['source']}")
    return list(best.values())


def _entries(overrides, key):
    """The list under `key`, skipping anything the wrong shape.

    overrides.json is meant to be hand-edited, so a stray value here is a user typo,
    not a bug. It used to raise straight out of the scan with no context.
    """
    raw = overrides.get(key)
    if raw is None:
        return []
    if not isinstance(raw, list):
        print(f"[overrides] {key!r} should be a list, got {type(raw).__name__} — ignoring")
        return []
    out = []
    for item in raw:
        if isinstance(item, dict) and item.get("id"):
            out.append(item)
        else:
            print(f"[overrides] skipping malformed entry in {key!r}: {item!r}")
    return out


_PROGRAM = ("launch", "exe_path", "exe_name")


def apply_overrides(games, overrides):
    out = []
    by_id = {g["id"]: g for g in games}

    if not isinstance(overrides, dict):
        print(f"[overrides] expected an object, got {type(overrides).__name__} — ignoring")
        overrides = {}

    for extra in _entries(overrides, "extra_games"):
        if extra["id"] not in by_id:
            record = _blank_record(extra)
            games.append(record)
            by_id[record["id"]] = record

    # Xbox, Battle.net, Riot, Rockstar and EA expose no ownership API we can read, so
    # anything from those libraries is listed by hand here and treated like any other
    # owned-but-not-installed game.
    for owned in _entries(overrides, "owned_games"):
        if owned["id"] not in by_id:
            record = _blank_owned_record(owned)
            games.append(record)
            by_id[record["id"]] = record

    for game in games:
        game.setdefault("found_name", game["name"])
        game.setdefault("found_appid", game.get("steam_appid"))
        rule = overrides.get(game["id"])
        if not rule:
            out.append(game)
            continue
        if not isinstance(rule, dict):
            print(f"[overrides] {game['id']!r} should map to an object — ignoring")
            out.append(game)
            continue
        if rule.get("hidden"):
            game["hidden"] = True
        if rule.get("name"):
            game["name"] = rule["name"]
        if rule.get("steam_appid"):
            try:
                game["steam_appid"] = int(rule["steam_appid"])
            except (TypeError, ValueError):
                print(f"[overrides] {game['id']!r}: steam_appid "
                      f"{rule['steam_appid']!r} is not a number — ignoring")
        if rule.get("art"):
            game["art_override"] = rule["art"]
        cover = rule.get("cover")
        if isinstance(cover, dict) and art.trusted(cover.get("url")):
            game["cover_chosen"] = {"url": cover["url"], "key": art.cover_key(cover["url"])}
        if rule.get("logo") is False:
            game["no_logo"] = True   # Steam's logo is wrong; write the name instead
        if rule.get("companions"):
            # Ids of other library entries to start alongside this one. One level only --
            # a companion's own companions are never followed, which is also what makes a
            # cycle impossible to build.
            game["companions"] = [c for c in rule["companions"] if isinstance(c, str)]
        if isinstance(rule.get("checked"), list):
            game["checked"] = [c for c in rule["checked"] if c in CHECKED]
        if rule.get("previous_ids"):
            game["previous_ids"] = rule["previous_ids"]
        if rule.get("exe"):
            # Kept for restore(), so that going back to the automatic choice needs no scan.
            game.setdefault("found_program", {k: game.get(k) for k in _PROGRAM})
            exe = rule["exe"]
            if not winpath.drive_of(exe) and game.get("install_dir"):
                exe = winpath.join(game["install_dir"], exe)
            game["launch"] = {"kind": "exe", "value": exe}
            game["exe_path"] = exe
            game["exe_name"] = winpath.basename(exe)
        out.append(game)
    return out


def _rel_exe(exe, old_name):
    """An exe override as a path below the game's own folder, wherever that now is."""
    if not winpath.drive_of(exe):
        return exe
    parts = exe.split("\\")
    lowered = [p.lower() for p in parts[:-1]]
    if old_name.lower() not in lowered:
        return None
    return "\\".join(parts[len(lowered) - lowered[::-1].index(old_name.lower()):])


def carry_moved(games, overrides, played_ids):
    """Point settings and playtime at a game folder that has moved. Returns {old: new}.

    A folder game's id is its path, so moving it to another drive makes it a new game with
    no history. An id we hold data for, whose folder is gone, and whose folder name turns
    up exactly once elsewhere, is that game. The old rule is left where it is, so nothing
    is lost if the guess is wrong or the folder moves back; `previous_ids` on the new rule
    records the link, which also stops the same move being applied twice.
    """
    if not isinstance(overrides, dict):
        return {}
    ids = {g["id"] for g in games}
    by_folder = {}
    for g in games:
        if g["source"] == "folder" and g.get("install_dir"):
            key = winpath.basename(g["install_dir"]).lower()
            by_folder.setdefault(key, []).append(g)

    adopted = {old for rule in overrides.values() if isinstance(rule, dict)
               for old in rule.get("previous_ids") or []}
    known = {k for k, v in overrides.items() if isinstance(v, dict)} | set(played_ids)

    moved = {}
    for old in sorted(known - ids - adopted):
        if not old.startswith("folder:"):
            continue
        drive, _, rest = old[len("folder:"):].partition("--")
        parts = rest.split("--")
        matches = by_folder.get(parts[-1].lower(), [])
        if len(matches) != 1 or winpath.exists(winpath.join(drive + ":", *parts)):
            continue

        new = matches[0]
        before = overrides.get(old)
        before = before if isinstance(before, dict) else {}
        rule = overrides.get(new["id"])
        rule = dict(rule) if isinstance(rule, dict) else {}
        for field in ("name", "steam_appid", "art", "logo", "hidden", "companions", "checked",
                      "type", "groups", "own_groups", "left_out", "favourite", "status"):
            if field in before:
                rule.setdefault(field, before[field])
        if before.get("exe") and "exe" not in rule:
            exe = _rel_exe(before["exe"], parts[-1])
            if exe and winpath.exists(winpath.join(new["install_dir"], exe)):
                rule["exe"] = exe
        chain = (rule.get("previous_ids") or []) + [old] + (before.get("previous_ids") or [])
        rule["previous_ids"] = [i for i in dict.fromkeys(chain) if i != new["id"]]
        overrides[new["id"]] = rule
        moved[old] = new["id"]

    for rule in overrides.values():
        if moved and isinstance(rule, dict) and isinstance(rule.get("companions"), list):
            rule["companions"] = [moved.get(c, c) if isinstance(c, str) else c
                                  for c in rule["companions"]]
    return moved


# Clients that start other things. Still listed, since they are how some games begin, but
# kept apart from the games. Minecraft Launcher is absent on purpose: it is the only thing
# a Minecraft install puts on disk, so it stands for the game.
_LAUNCHERS = re.compile(
    r"^(battle\.net|epic games launcher|loading bay|riot client|curseforge|modrinth( app)?|"
    r"rockstar games launcher|ea app|origin|ubisoft connect|uplay|gog galaxy|steam|xbox|"
    r"prism launcher|heroic( games launcher)?|playnite)$", re.I)
_TOOLS = re.compile(
    r"^(content manager|trucksbook( client)?|valorant tracker|source filmmaker|"
    r"steam 360 video player|.*\b(benchmark tool|gamepad tester|resource archiver|"
    r"pre-game editor))$", re.I)

TYPES = ("game", "launcher", "tool")
CHECKED = ("group", "cover", "missing")   # what "Leave it" was said to in Check the library
STATUSES = groups.STATUSES   # set by hand; most games have none


def _auto_type(name):
    name = name.strip()
    return "launcher" if _LAUNCHERS.match(name) else "tool" if _TOOLS.match(name) else "game"


def restore(game):
    """Put back what the scanner found, undoing enrich() and the overrides.

    Both only ever set fields. Re-applying them to a record in place has to start from the
    scanner's version, or a cleared rule leaves its last value stuck until the next scan.
    """
    if "found_name" in game:
        game["name"] = game["found_name"]
        game["steam_appid"] = game["found_appid"]
    game.update(game.pop("found_program", {}))
    for derived in ("hidden", "art_override", "cover_chosen", "no_logo", "companions", "checked", "type",
                    "groups", "left_out", "moods", "favourite", "status", "match", "store_title", "covers", "heroes"):
        game.pop(derived, None)


def enrich(games, overrides):
    """Add what Steam knows: the proper title, cover addresses, and groups.

    Runs after apply_overrides, so a corrected appid is what gets looked up and a name or
    group chosen by hand is never replaced.
    """
    rules = overrides if isinstance(overrides, dict) else {}

    def rule(game):
        found = rules.get(game["id"])
        return found if isinstance(found, dict) else {}

    for game in games:
        chosen = rule(game).get("type")
        game["type"] = chosen if chosen in TYPES else _auto_type(game["found_name"])

    unknown = [g for g in games if g["type"] == "game" and not g.get("steam_appid")]
    found = storeinfo.match([(g["found_name"], g.get("exe_name")) for g in unknown])
    for game in games:
        if rule(game).get("steam_appid"):
            game["match"] = "pinned"
    for game in unknown:
        hit = found.get(game["found_name"])
        if hit:
            game["steam_appid"] = hit["appid"] or None
            game["match"] = hit["level"] or "none"

    details = storeinfo.items([g.get("steam_appid") for g in games if g["type"] == "game"])
    taken = {titles.key(g["name"]) for g in games
             if g.get("installed", True) and not g.get("missing")}
    for game in games:
        known = details.get(game.get("steam_appid")) or {}
        if known.get("covers"):
            game["covers"] = known["covers"]
        if known.get("heroes"):
            game["heroes"] = known["heroes"]
        if known.get("title"):
            game["store_title"] = known["title"]

        if not rule(game).get("name") and not game.get("user_added"):
            name = titles.clean(game["name"])
            official = known.get("title")
            # A name Steam only shouts is not a correction: "Elden Ring", not "ELDEN RING".
            # Only a folder's name needs correcting; every launcher supplies a real title.
            if (official and game["source"] == "folder"
                    and _names_exactly(game, official)
                    and not (official.isupper() and titles.key(official) == titles.key(name))
                    and (titles.key(official) == titles.key(name)
                         or titles.key(official) not in taken)):
                name = official
                taken.add(titles.key(name))
            game["name"] = name

        game["moods"] = groups.for_tags(known.get("tags") or []) if game["type"] == "game" else []
    place_in_groups(games, rules)
    return games


def place_in_groups(games, overrides):
    """Work out `groups`, `left_out`, `favourite` and `status` from the rules. Needs only what the
    games carry already, so it can run again at any moment, for any number of games. The page adds
    the groups that fill themselves."""
    listed = groups.settle(overrides.get("groups"))
    for game in games:
        rule = overrides.get(game["id"])
        rule = rule if isinstance(rule, dict) else {}
        game["groups"] = (groups.resolve(rule, game.get("moods") or [], listed)
                          if game.get("type") == "game" else [])
        game["left_out"] = groups.left_out(rule, listed)
        game["favourite"] = rule.get("favourite") is True
        game["status"] = rule["status"] if rule.get("status") in STATUSES else None


def _names_exactly(game, official):
    """True when the official title is this game's own name, properly written."""
    if titles.compare(game["found_name"], official) == titles.EXACT:
        return True
    other = titles.from_exe(game["found_name"], game.get("exe_name"))
    return bool(other) and titles.compare(other, official) == titles.EXACT


def drop_owned_copies(games):
    """Remove a not-installed entry once a match shows the game is installed after all.

    _collect_owned already does this by name and appid, but a folder game has neither
    until it has been matched.
    """
    here = [g for g in games if g.get("installed", True)]
    appids = {g["steam_appid"] for g in here if g.get("steam_appid")}
    names = {titles.key(g["name"]) for g in here}
    return [g for g in games if g.get("installed", True)
            or not (g.get("steam_appid") in appids or titles.key(g["name"]) in names)]


def hide_replaced(games):
    """Hide a hand-added entry whose file is gone when the same game is installed.

    Hidden rather than dropped, so it can still be edited or removed from the UI. With no
    installed copy it stays visible and marked missing: the drive may just be unplugged.
    """
    present = [g for g in games if g.get("installed", True) and not g.get("missing")]
    names = {_NAME_KEY.sub("", g["name"].lower()) for g in present}
    exes = {g["exe_name"].lower() for g in present if g.get("exe_name")}
    for g in games:
        if not g.get("missing"):
            continue
        exe = (g.get("exe_name") or "").lower()
        generic = exe[:-4] in exefind.GENERIC_NAMES
        if _NAME_KEY.sub("", g["name"].lower()) in names or (exe in exes and not generic):
            g["hidden"] = True
            print(f"[scan] {g['name']}: added by hand, file missing, installed elsewhere "
                  f"-> hidden")


def _blank_owned_record(owned):
    """A hand-listed game from a library we cannot query."""
    url = owned.get("install_url") or owned.get("url")
    return {
        "id": owned["id"],
        "name": owned.get("name") or owned["id"],
        "source": owned.get("source", "manual"),
        "installed": False,
        "install_dir": None,
        "launch": ({"kind": "url", "value": url} if url
                   else {"kind": "none", "value": None}),
        "exe_name": None,
        "exe_path": None,
        "size_bytes": 0,
        "last_played": None,
        "steam_appid": owned.get("steam_appid"),
    }


def _blank_record(extra):
    """A game the scanners cannot see, listed by hand or added from the UI.

    `exe` may carry `args`; `url` covers launcher protocols and web apps. A url entry has
    no executable, so it gets neither icon-derived cover art nor playtime tracking.
    """
    exe = extra.get("exe")
    args = [str(a) for a in (extra.get("args") or [])]
    if exe:
        launch = ({"kind": "exe_args", "value": exe, "args": args} if args
                  else {"kind": "exe", "value": exe})
    elif extra.get("url"):
        launch = {"kind": "url", "value": extra["url"]}
    else:
        launch = {"kind": "none", "value": None}
    return {
        "id": extra["id"],
        "name": extra.get("name") or extra["id"],
        "source": extra.get("source", "manual"),
        "installed": True,
        "install_dir": extra.get("install_dir") or (winpath.dirname(exe) if exe else None),
        "launch": launch,
        "exe_name": winpath.basename(exe) if exe else None,
        "exe_path": exe,
        # A loose .ico or a different binary to take the cover art from. Launcher-hosted
        # apps need it: their exe is the launcher, whose icon is the launcher's.
        "icon_path": extra.get("icon") or None,
        "size_bytes": 0,
        "last_played": None,
        "steam_appid": extra.get("steam_appid"),
        "missing": bool(exe and not winpath.exists(exe)),
        # What the UI keys "Edit"/"Remove" off. Not `source == "manual"`: that is only a
        # default here, and a hand-written entry may legitimately set its own.
        "user_added": True,
    }


def run(verbose=False, write=True):
    config.ensure_dirs()
    cfg = config.load()
    games = dedupe_by_name(collect(cfg, verbose), verbose)

    # Read again, not reused from above: the scan takes long enough for the UI to have
    # saved something in the meantime, and this writes the file back.
    # A file that exists but does not parse is a typo in a hand edit; leave it be.
    with config.OVERRIDES_LOCK:
        overrides = config.read_json(config.OVERRIDES_JSON, None)
        readable = overrides is not None or not os.path.exists(config.OVERRIDES_JSON)
        overrides = {} if overrides is None else overrides
        moved = {}
        if readable:
            moved = carry_moved(games, overrides, config.read_json(config.PLAYTIME_JSON, {}))
        else:
            print("[overrides] data/overrides.json is not valid JSON — ignoring it")
        for old, new in moved.items():
            print(f"[scan] moved: {old} -> {new}")
        if moved and write:
            config.write_json(config.OVERRIDES_JSON, overrides)

    games = drop_owned_copies(enrich(apply_overrides(games, overrides), overrides))
    hide_replaced(games)
    games.sort(key=lambda g: g["name"].lower())

    payload = {"schema": SCHEMA, "generated": int(time.time()), "count": len(games), "games": games}
    if write:
        config.write_json(config.LIBRARY_JSON, payload)
    return payload


def _print_table(games):
    by_source = {}
    for g in games:
        label = g["source"] if g.get("installed", True) else f"{g['source']} (owned)"
        by_source.setdefault(label, []).append(g)

    for source in sorted(by_source):
        rows = sorted(by_source[source], key=lambda g: g["name"].lower())
        print(f"\n=== {source}  ({len(rows)}) " + "=" * 40)
        for g in rows:
            flag = "H" if g.get("hidden") else " "
            size = f"{g['size_bytes'] / 2**30:6.1f}G" if g.get("size_bytes") else "      -"
            print(f" {flag} {g['name'][:38]:40s} {size}  {g.get('exe_name') or g['launch']['kind']}")


def _selftest(games, min_games=0):
    """Structural invariants that must hold on any machine.

    What this deliberately no longer does is assert against one specific library. It
    used to check for hardcoded ids like "folder:GVALORANT" and for ">=60 installed" --
    the first could never match (folder_id turns "G:\\VALORANT" into "folder:G--VALORANT",
    so those literals were dead from the first commit and quietly tested nothing), and
    the second simply fails for everybody else. The behaviour they were meant to protect
    -- decoy folders staying out, an uninstaller never winning -- is covered properly by
    tests/test_exefind.py, which builds its own trees and runs anywhere.

    Pass --expect-min-games to assert a floor against your own library.
    """
    failures = []

    installed = [g for g in games if g.get("installed", True)]
    owned = [g for g in games if not g.get("installed", True)]

    if min_games and len(installed) < min_games:
        failures.append(f"expected >={min_games} installed games, got {len(installed)}")

    installed_appids = {g["steam_appid"] for g in installed if g.get("steam_appid")}
    for g in owned:
        if g.get("steam_appid") and g["steam_appid"] in installed_appids:
            failures.append(f"owned duplicate of an installed game: {g['name']}")
        if g.get("install_dir"):
            failures.append(f"{g['name']}: not installed but has an install_dir")
        if not g["launch"].get("value"):
            failures.append(f"{g['name']}: owned record has no install command")

    seen_names = {}
    for g in games:
        if g.get("missing") and g.get("hidden"):
            continue  # superseded by the installed copy, and already out of sight
        key = _NAME_KEY.sub("", g["name"].lower())
        if key in seen_names:
            failures.append(
                f"duplicate game: {g['name']} ({g['source']}) and "
                f"{seen_names[key]['name']} ({seen_names[key]['source']})")
        seen_names[key] = g

    for g in games:
        if not g.get("id") or not g.get("name"):
            failures.append(f"record missing id/name: {g}")
        if "installed" not in g:
            failures.append(f"{g['name']}: record has no installed flag")
        if g["launch"]["kind"] != "none" and not g["launch"].get("value"):
            failures.append(f"{g['name']}: launch kind {g['launch']['kind']} has no value")

    print("\n" + "=" * 60)
    if failures:
        for f in failures:
            print(f"FAIL  {f}")
        print(f"\n{len(failures)} check(s) failed")
        return 1
    print(f"PASS  {len(games)} games ({len(installed)} installed, "
          f"{len(owned)} owned), all checks green")
    return 0


def main():
    config.safe_console()
    ap = argparse.ArgumentParser(description="Scan the game library.")
    ap.add_argument("--dry-run", action="store_true", help="print results, do not write")
    ap.add_argument("--selftest", action="store_true", help="assert structural invariants")
    ap.add_argument("--expect-min-games", type=int, default=0, metavar="N",
                    help="also require at least N installed games (your library, not a "
                         "portable check)")
    ap.add_argument("-v", "--verbose", action="store_true")
    args = ap.parse_args()

    payload = run(verbose=args.verbose, write=not (args.dry_run or args.selftest))
    games = payload["games"]

    _print_table(games)
    visible = [g for g in games if not g.get("hidden")]
    on_disk = [g for g in games if g.get("installed", True)]
    print(f"\nTotal: {len(games)} ({len(visible)} visible, {len(on_disk)} installed, "
          f"{len(games) - len(on_disk)} owned)")

    if args.selftest:
        return _selftest(games, args.expect_min_games)
    if not args.dry_run:
        print(f"Wrote {config.LIBRARY_JSON}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
