# Playtime and stats

[Back to the README](../README.md)

## What is counted

Every installed game is counted while it runs, whether it was started here, from Steam, from
another launcher or from the desktop. Every 15 seconds the dashboard asks Windows which
programs are running and matches them to games by full path. Any program inside a game's own
folder counts for that game, apart from launchers, crash handlers and similar helpers.

- A session starts when Windows says the program started, so a game that was already open
  counts in full, and restarting the dashboard during a game changes nothing.
- Time the PC spends asleep is not counted, and neither are sessions under 30 seconds.
- Launchers, tools and anything used under **Launch with** are not counted. An app added by
  hand is a game unless its `type` says otherwise.
- When two entries share one program, it counts only if you started one of them from here.
- Minecraft counts while it runs on the Java that the Minecraft, Modrinth or CurseForge
  launcher installs for it.

For Steam games, Steam's own lifetime hours are read from its files on this PC, adding up
every account that has signed in here. Steam already counted the sessions the dashboard saw,
so only time after Steam's last-played time is added on top. Steam's files are never written.

If the wrong program was found for a game outside its own folder, fix it with **Choose
the program** under More. Games played while the dashboard is not running can only be known from Steam.

## Stats

Choose the last 7 or 30 days, a year, or all time. Press a month to see its days, and a day to see its games.
**Your year** is a summary to step through, page by page.

The numbers come from the sessions the dashboard sees while it is running. It says where they stop:

- Until 24 December 2026 only games started from the dashboard were counted. Those hours have a darker colour.
- Steam's totals have no dates, so they are only in **All time**.
- Months from before the first session say "not counted yet".

<img src="images/stats.webp" width="900" alt="Stats of a year: hours, days, the longest session and the busiest day, and the most played games with a bar for each">

<img src="images/your-year.webp" width="900" alt="A page of the yearly summary: the most played game with its logo, its hours, sessions and days, over its art">
