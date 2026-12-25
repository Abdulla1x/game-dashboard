"""One dashboard at a time.

Two of them would each run a playtime tracker and write to the same files in data/. The port
cannot settle that alone: a second one may have been given another port. So the running one
holds a lock on a file in data/. The system lets go of it when the program ends, also after a
crash, so a leftover file means nothing.
"""

import os

import config

_held = None   # the open file. Closing it would let go of the lock.


def _lock(fh):
    """Lock the first byte, or raise OSError when somebody else has."""
    if os.name == "nt":
        import msvcrt
        msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
    else:
        import fcntl
        fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)


def claim():
    """Whether this is the only dashboard that uses data/. True keeps it so until release()."""
    global _held
    if _held:
        return False
    os.makedirs(config.DATA_DIR, exist_ok=True)
    fh = open(os.path.join(config.DATA_DIR, "running.lock"), "a+b")
    try:
        fh.seek(0)
        _lock(fh)
    except OSError:
        fh.close()
        return False
    _held = fh
    return True


def release():
    global _held
    if _held:
        _held.close()
        _held = None
