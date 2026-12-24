"""List running programs: name, full path and start time.

Three documented Win32 calls through ctypes, about 10 ms for a few hundred processes, where
starting `tasklist` cost about 330 ms every time. Only PROCESS_QUERY_LIMITED_INFORMATION is
ever asked for. It is the least Windows offers, enough for the path and the start time, and
it cannot read another program's memory.
"""

import collections
import ctypes
import subprocess

import winpath

# path and started are None when Windows will not say, which is normal for system services.
Process = collections.namedtuple("Process", "name path started")

_SNAP_PROCESSES = 0x2
_QUERY_LIMITED = 0x1000
_INVALID_HANDLE = ctypes.c_void_p(-1).value
_MAX_PATH = 32768
# Windows counts 100 ns steps from 1601.
_EPOCH_OFFSET = 11644473600


def running():
    """Every running program, or None when the list could not be read.

    None is not an empty list: treating a failed look as "nothing is running" would end
    every open session.
    """
    try:
        found = _toolhelp() if winpath.ON_WINDOWS else _tasklist()
    except (OSError, subprocess.SubprocessError) as exc:
        print(f"[processes] {exc}")
        return None
    return found or None


def _tasklist():
    """WSL only, for development. Names, with no paths or start times."""
    proc = subprocess.run(["tasklist.exe", "/FO", "CSV", "/NH"], capture_output=True,
                          text=True, errors="replace", timeout=30, cwd="/mnt/c")
    return [Process(line.split('","', 1)[0][1:], None, None)
            for line in proc.stdout.splitlines() if line.startswith('"')]


_api = None


def _kernel32():
    global _api
    if _api:
        return _api
    from ctypes import wintypes as w

    class Entry(ctypes.Structure):
        _fields_ = [("dwSize", w.DWORD), ("cntUsage", w.DWORD), ("pid", w.DWORD),
                    ("heap", ctypes.c_size_t), ("module", w.DWORD), ("threads", w.DWORD),
                    ("parent", w.DWORD), ("priority", w.LONG), ("flags", w.DWORD),
                    ("exe", w.WCHAR * 260)]

    k = ctypes.WinDLL("kernel32", use_last_error=True)
    k.CreateToolhelp32Snapshot.argtypes = [w.DWORD, w.DWORD]
    k.CreateToolhelp32Snapshot.restype = w.HANDLE
    k.Process32FirstW.argtypes = k.Process32NextW.argtypes = [w.HANDLE, ctypes.POINTER(Entry)]
    k.OpenProcess.argtypes = [w.DWORD, w.BOOL, w.DWORD]
    k.OpenProcess.restype = w.HANDLE
    k.QueryFullProcessImageNameW.argtypes = [w.HANDLE, w.DWORD, w.LPWSTR,
                                             ctypes.POINTER(w.DWORD)]
    k.GetProcessTimes.argtypes = [w.HANDLE] + [ctypes.POINTER(w.FILETIME)] * 4
    k.CloseHandle.argtypes = [w.HANDLE]
    _api = (k, Entry)
    return _api


def _toolhelp():
    k, Entry = _kernel32()
    snapshot = k.CreateToolhelp32Snapshot(_SNAP_PROCESSES, 0)
    if snapshot == _INVALID_HANDLE:
        raise ctypes.WinError(ctypes.get_last_error())
    listed = []
    try:
        entry = Entry()
        entry.dwSize = ctypes.sizeof(Entry)
        more = k.Process32FirstW(snapshot, ctypes.byref(entry))
        while more:
            listed.append((entry.pid, entry.exe))
            more = k.Process32NextW(snapshot, ctypes.byref(entry))
    finally:
        k.CloseHandle(snapshot)

    buffer = ctypes.create_unicode_buffer(_MAX_PATH)
    return [Process(name, *_details(k, pid, buffer)) for pid, name in listed]


def _details(k, pid, buffer):
    """(path, start time) of one process, each None when Windows refuses."""
    from ctypes import wintypes as w

    handle = k.OpenProcess(_QUERY_LIMITED, False, pid)
    if not handle:
        return None, None
    try:
        length = w.DWORD(_MAX_PATH)
        path = (buffer.value if k.QueryFullProcessImageNameW(
            handle, 0, buffer, ctypes.byref(length)) else None)
        born, *rest = [w.FILETIME() for _ in range(4)]
        started = None
        if k.GetProcessTimes(handle, ctypes.byref(born), *[ctypes.byref(t) for t in rest]):
            ticks = (born.dwHighDateTime << 32) | born.dwLowDateTime
            started = ticks / 1e7 - _EPOCH_OFFSET if ticks else None
        return path, started
    finally:
        k.CloseHandle(handle)
