# Security

[Back to the README](../README.md)

The server binds `127.0.0.1` only and has no authentication, because it can start
arbitrary executables. **Do not change the bind address and do not put it behind a tunnel.**

Loopback is not a boundary against your own browser, though: any page you have open can
send requests to `127.0.0.1`. So every request is checked for a matching `Host` header
(which blocks DNS rebinding), a same-origin `Origin` when one is present, and
`Content-Type: application/json` on POST — the last is what forces a CORS preflight that a
cross-origin page cannot pass. An executable *corrected* over HTTP must resolve inside
that game's own install folder, and cover art is verified by magic bytes rather than file
extension, so the art endpoint cannot be turned into a file reader.

Adding a game by hand is the one route that names a program the dashboard has never seen,
which is the entire point of the feature — so it is fenced rather than forbidden. The
target must already exist on disk and be a `.exe`, `.lnk` or `.url` outside the Windows
directory, or a link whose scheme is on a fixed list. That narrows what a bug in the
request guard would be worth. It is not itself the boundary; the guard is.

Uninstalling takes a game's id and nothing else. The command comes from Windows' own list each time,
and is never sent to the page. The cover picker works the same way: the page gets short keys, and
only a key the server handed out leads to a picture, on a fixed list of hosts.

A hand-edited `data/overrides.json` is deliberately *not* subject to those limits: that
file is already trusted, and the constraint belongs at the HTTP boundary.

If you find something, please open an issue.
