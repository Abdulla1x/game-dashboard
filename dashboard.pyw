"""Entry point. Run with pythonw.exe so no console window appears.

Started automatically at login by the Startup shortcut that install.py creates. Safe to
run twice: the second one notices the first and stops, see alone.py.

Copyright (C) 2026 Mohammad Abdullah

This program is free software: you can redistribute it and/or modify it under the terms
of the GNU General Public License as published by the Free Software Foundation, either
version 3 of the License, or (at your option) any later version. It is distributed
WITHOUT ANY WARRANTY; see the GNU General Public License for more details.
"""

import sys

import server


def main():
    # Already running is not an error: the shortcut may simply have been used twice.
    server.serve(open_browser="--open" in sys.argv)
    return 0


if __name__ == "__main__":
    sys.exit(main())
