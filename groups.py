"""Groups by what you feel like playing, worked out from Steam's store tags.

Steam returns a game's tags strongest first. Each group lists the tags that suggest it and
how far down that list to look: "Building" in fourth place says something about a game,
"Co-op" in fourteenth does not.

Groups are stored as plain names, so a group the user makes up later is just another name.
"""

MAX_PER_GAME = 2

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
