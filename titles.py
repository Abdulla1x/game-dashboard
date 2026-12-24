"""Decide whether two titles name the same game.

Steam's search always returns *something*, and the near misses are exactly the ones that
hurt: "Subnautica" finds "Subnautica 2" first, and "OSU" finds "McOsu". A similarity ratio
scores those highly because most of the letters agree. What tells games apart is the
sequel number and the meaningful words, so those have to agree outright.
"""

import difflib
import re
import unicodedata

EXACT = "exact"    # same game: safe to take the name as well as the cover
LIKELY = "likely"  # probably the same: take the cover, leave the name, ask the user

_SYMBOLS = re.compile("[\u2122\u00ae\u00a9]")
_APOSTROPHES = re.compile("['\u2018\u2019\u0060\u00b4]")
_WORD = re.compile(r"[^\W_]+")
_CAMEL = re.compile(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[a-z])(?=[0-9])")
_VERSION = re.compile(r"\bv?\d+(?:\.\d+)+\b|\bv\d+\b", re.I)

_SHORT_FORMS = [(re.compile(rf"\b{short}\b", re.I), full) for short, full in (
    ("gta", "Grand Theft Auto"),
    ("nfs", "Need for Speed"),
    ("cod", "Call of Duty"),
    ("rdr", "Red Dead Redemption"),
    ("sim", "Simulator"),
    ("dc", "Director's Cut"),
    ("goty", "Game of the Year"),
)]

# Words that say which release this is, not which game.
_EDITION = re.compile(
    r"\b(game of the year|early access|directors cut|definitive|complete|deluxe|ultimate|"
    r"remastered|anniversary|enhanced|legacy|special|gold|premium|standard|edition|season|"
    r"repack|multiplayer)\b")
# Owners some shops put in front of the title and some leave off.
_OWNER = re.compile(r"^(marvels|tom clancys|sid meiers|ea sports)\s+")
_FILLER = {"the", "a", "an", "and", "of"}
_ROMAN = {"ii": "2", "iii": "3", "iv": "4", "v": "5", "vi": "6", "vii": "7",
          "viii": "8", "ix": "9", "x": "10"}


def key(text):
    """Letters and digits only, for lookups and spotting duplicates."""
    return re.sub(r"[^a-z0-9]+", "", (text or "").lower())


def clean(title):
    """A store title without the trademark signs."""
    return " ".join(_SYMBOLS.sub("", title or "").split())


def spaced(name):
    """"FallGuys" -> "Fall Guys", "FarmingSim2022" -> "Farming Sim 2022"."""
    return _CAMEL.sub(" ", name)


def expand(name):
    for pattern, full in _SHORT_FORMS:
        name = pattern.sub(full, name)
    return name


def _plain(name):
    text = unicodedata.normalize("NFKD", _SYMBOLS.sub("", name or ""))
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = expand(spaced(_VERSION.sub(" ", text)))
    return " ".join(_WORD.findall(_APOSTROPHES.sub("", text).lower()))


def _core(name):
    """(words, numbers) that identify the game."""
    plain = _plain(name)
    stripped = _EDITION.sub(" ", _OWNER.sub("", plain))
    # A game can be called nothing but an edition word; then that word is its name.
    parts = [_ROMAN.get(w, w) for w in (stripped.split() or plain.split())]
    words = [w for w in parts if w not in _FILLER and not w.isdigit()]
    return words, [int(w) for w in parts if w.isdigit()]


def _one_typo(a, b):
    if len(a) != len(b):
        return False
    pairs = [(x, y) for x, y in zip(a, b) if x != y]
    return (len(pairs) == 1 and min(map(len, pairs[0])) >= 5
            and difflib.SequenceMatcher(None, *pairs[0]).ratio() >= 0.85)


def compare(ours, theirs):
    """EXACT, LIKELY, or None when these are different games."""
    a, a_nums = _core(ours)
    b, b_nums = _core(theirs)
    if a_nums != b_nums or not (a or a_nums) or not (b or b_nums):
        return None
    if "".join(a) == "".join(b):
        return EXACT
    if _one_typo(a, b):
        return LIKELY
    # A numbered title pins the game down even without its subtitle: "The Witcher 3" can
    # only be "The Witcher 3: Wild Hunt". Without a number the subtitle is the difference
    # between two games, as with "Subnautica: Below Zero".
    if a and a_nums and b[:len(a)] == a:
        return LIKELY
    return None


def closeness(ours, theirs):
    """Tie-break between several matches, such as two editions of one game."""
    return difflib.SequenceMatcher(None, _plain(ours), _plain(theirs)).ratio()


def search_terms(name):
    """What to type into a store search, most faithful first."""
    split = spaced(name)
    full = expand(split)
    bare = _EDITION.sub(" ", _APOSTROPHES.sub("", _VERSION.sub(" ", full)).lower())
    bare = " ".join(_WORD.findall(bare))
    out = []
    for term in (name, split, full, bare):
        term = " ".join(term.split())
        if len(term) >= 2 and term.lower() not in [t.lower() for t in out]:
            out.append(term)
    return out


def from_exe(folder, exe_name):
    """A title from the executable when the folder is one word with junk on the end.

    Repacks do this: "SomeGamex7Q" holding "SomeGame 0.1-Win64.exe". Folders of several
    words are left alone, since there the extra words are likely to matter.
    """
    stem = re.sub(r"\.exe$", "", exe_name or "", flags=re.I)
    stem = re.sub(r"[\s_-]+(v?\d+(\.\d+)+|win(32|64)|x64|x86|shipping)\b.*$", "", stem,
                  flags=re.I)
    if re.search(r"\s", folder.strip()) or len(key(stem)) < 5:
        return None
    if key(stem) == key(folder) or not key(folder).startswith(key(stem)):
        return None
    return stem
