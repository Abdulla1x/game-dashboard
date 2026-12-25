"""What the recorded sessions add up to: per week, month and year, for the stats screens.

Everything is worked out here once and the page only draws it. Time zones, midnight and games
that moved are easier to test here. Nothing is said that the sessions do not support:

- Before the first session nothing was counted, which is not the same as nothing played.
- Until EVERY_GAME only games started from the dashboard were counted, so that time is kept
  apart as `partly`.
- Steam's hours have no dates. They are in the "all" period and in no other.

playtime.json is only read. The names of games are kept in a file of their own, because the
hours of a game stay when it is uninstalled and its name does not.
"""

import calendar
import datetime
import os
import threading
import time

import config

# No version from before 25 December 2026 counted a game that was started anywhere else.
EVERY_GAME = datetime.date(2026, 12, 25)
HOURS = 3            # hours in one part of the day
_lock = threading.Lock()
_known = {"asked": None, "answer": None}


def _names_json():
    return os.path.join(config.DATA_DIR, "played_names.json")


def _owners(games):
    """{id: game}, also under the ids it had in folders it used to live in."""
    owners = {}
    for game in games:
        for old in game.get("previous_ids") or []:
            owners.setdefault(old, game)
    owners.update((game["id"], game) for game in games)
    return owners


def remember_names(stats, games):
    """Keep what the played games are called, for when they are gone from the library."""
    owners = _owners(games)
    with _lock:
        names = config.read_json(_names_json(), {})
        if not isinstance(names, dict):
            return
        now = {i: {"name": owners[i]["name"], "type": owners[i].get("type", "game"),
                   "hidden": bool(owners[i].get("hidden"))} for i in stats if i in owners}
        if any(names.get(i) != kept for i, kept in now.items()):
            config.write_json(_names_json(), {**names, **now})


# -- reading the sessions --------------------------------------------------


def _pieces(start, end):
    """(date, hour, seconds) for a stretch of time, cut at every full hour of the local clock."""
    while start < end:
        local = time.localtime(start)
        until = min(end, start + 3600 - local.tm_min * 60 - local.tm_sec)
        yield datetime.date(*local[:3]), local.tm_hour, until - start
        start = until


def _sessions(stats, games):
    """([(id, start, end)] oldest first, {id: name of a game that is gone}).

    Launchers, tools and hidden games are left out, also when they are gone by now.
    """
    owners, names = _owners(games), config.read_json(_names_json(), {})
    names = names if isinstance(names, dict) else {}
    found, gone = [], {}
    for recorded, entry in stats.items():
        game = owners.get(recorded)
        about = game or names.get(recorded) or {}
        if about.get("type", "game") != "game" or about.get("hidden"):
            continue
        sessions = [(int(s["start"]), int(s["end"])) for s in entry.get("sessions") or []
                    if s["end"] > s["start"]]
        if sessions and not game:
            gone[recorded] = about.get("name") or ""
        found += [(game["id"] if game else recorded, *s) for s in sessions]
    return sorted(found, key=lambda s: s[1:]), gone


def _sum():
    return {"seconds": 0, "partly": 0}   # partly: how much of it is from before EVERY_GAME


def _add(total, day, seconds):
    total["seconds"] += seconds
    if day < EVERY_GAME:
        total["partly"] += seconds


class _Days:
    """Every day that was played, cut up once. The periods are sums of these."""

    def __init__(self, sessions):
        self.sessions = [(i, a, b, [*_pieces(a, b)]) for i, a, b in sessions]
        self.games = {}   # date -> {id: seconds}
        self.parts = {}   # date -> seconds in each part of the day
        for game_id, _, _, pieces in self.sessions:
            for day, hour, seconds in pieces:
                games = self.games.setdefault(day, {})
                games[game_id] = games.get(game_id, 0) + seconds
                self.parts.setdefault(day, [0] * (24 // HOURS))[hour // HOURS] += seconds
        self.seconds = {day: sum(games.values()) for day, games in self.games.items()}
        self.first = min(self.games, default=None)

    def bar(self, key, first, last, today):
        """One bar of a chart, for the days from `first` to `last`."""
        if last < self.first:
            return {"key": key, "is": "before"}   # nothing was counted yet
        if first > today:
            return {"key": key, "is": "after"}
        days = [d for d in self.seconds if first <= d <= last]
        found = _sum()
        for day in days:
            _add(found, day, self.seconds[day])
        return {"key": key, "is": "counted", **found}

    def period(self, first, last, today, bars):
        """Everything about the days from `first` to `last`, or None when there are none."""
        days = sorted(d for d in self.seconds if first <= d <= last)
        if not days:
            return None
        games, weekdays = {}, [_sum() for _ in range(7)]
        parts = [_sum() for _ in range(24 // HOURS)]
        for day in days:
            _add(weekdays[day.weekday()], day, self.seconds[day])
            for part, seconds in zip(parts, self.parts[day]):
                _add(part, day, seconds)
            for game_id, seconds in self.games[day].items():
                about = games.setdefault(game_id, {"id": game_id, "days": 0, "sessions": 0, **_sum()})
                _add(about, day, seconds)
                about["days"] += 1
        inside = [s for s in self.sessions if any(first <= day <= last for day, _, _ in s[3])]
        for game_id, *_ in inside:
            games[game_id]["sessions"] += 1
        # Whole sessions only: one that began before the period is not cut short to fit.
        begun = [s for s in inside if first <= s[3][0][0] <= last]
        longest = max(begun, key=lambda s: s[2] - s[1], default=None)
        busiest = max(days, key=lambda d: self.seconds[d])
        return {
            "from": str(max(first, self.first)), "to": str(min(last, today)),
            "seconds": sum(self.seconds[d] for d in days), "days": len(days),
            "sessions": len(inside), "partly": days[0] < EVERY_GAME,
            "games": sorted(games.values(), key=lambda g: -g["seconds"]),
            "bars": bars, "weekdays": weekdays, "parts": parts,
            "longest": longest and {"id": longest[0], "start": longest[1], "end": longest[2]},
            "busiest": {"day": str(busiest), "seconds": self.seconds[busiest]},
        }


def _between(first, last):
    return [first + datetime.timedelta(days=n) for n in range((last - first).days + 1)]


def _month(year, month):
    return (datetime.date(year, month, 1),
            datetime.date(year, month, calendar.monthrange(year, month)[1]))


def work_out(stats, games, all_time, now):
    """The whole answer. `all_time` is {id: seconds} with Steam's hours in it."""
    sessions, gone = _sessions(stats, games)
    today = datetime.date(*time.localtime(now)[:3])
    played = _Days(sessions)
    periods = {}

    def add(key, first, last, bars):
        found = played.period(first, last, today, bars)
        if found:
            periods[key] = found

    def by_day(first, last):
        return [played.bar(str(day), day, day, today) for day in _between(first, last)]

    if sessions:
        for count in (7, 30):
            first = today - datetime.timedelta(days=count - 1)
            add(str(count), first, today, by_day(first, today))
        for year in sorted({day.year for day in played.seconds}, reverse=True):
            months = [(f"{year}-{m:02}", *_month(year, m)) for m in range(1, 13)]
            add(str(year), months[0][1], months[-1][2],
                [played.bar(*month, today) for month in months])
            for key, first, last in months:
                add(key, first, last, by_day(first, last))

    total = dict(all_time)
    for game_id, start, end in sessions:
        if game_id in gone:
            total[game_id] = total.get(game_id, 0) + end - start
    ranked = [{"id": i, "seconds": s} for i, s in sorted(total.items(), key=lambda t: -t[1]) if s]
    if ranked:
        periods["all"] = {"seconds": sum(g["seconds"] for g in ranked), "games": ranked}

    return {
        "today": str(today),
        "since": str(played.first) if sessions else None,
        "everyGameSince": str(EVERY_GAME),
        "choices": [key for key in periods if "-" not in key],   # a month is opened from its year
        "periods": periods,
        "days": {str(day): sorted(games.items(), key=lambda g: -g[1])
                 for day, games in played.games.items()},
        "gone": gone,
    }


def summary(stats, games, all_time, now=None):
    """The answer for /api/stats, worked out again only when something in it could differ."""
    now = time.time() if now is None else now
    asked = (time.localtime(now)[:3],
             [(i, len(e.get("sessions") or []), e.get("total_seconds")) for i, e in stats.items()],
             [(g["id"], g.get("type"), g.get("hidden"), g.get("previous_ids")) for g in games],
             all_time)
    if _known["asked"] != asked:
        answer = work_out(stats, games, all_time, now)
        _known.update(asked=asked, answer=answer)
        return answer
    return _known["answer"]
