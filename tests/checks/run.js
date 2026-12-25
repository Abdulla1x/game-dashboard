// Runs the check named in the address and sends back what it found.

const FILES = ["covers", "game", "groups", "library", "moving", "pick", "settings", "sound", "space", "speed", "stats", "themes", "typing"];

const send = (result) => fetch("/result", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(result),
});
addEventListener("error", (event) => send({ error: `${event.message} ${event.error?.stack}` }));
addEventListener("unhandledrejection", (event) => send({ error: String(event.reason?.stack) }));

try {
  // Loaded here, so a mistake in one of them is reported at once and not as a check that hangs.
  const files = await Promise.all(FILES.map((name) => import(`/checks/${name}.js`)));
  while (!document.documentElement.dataset.ready) await new Promise((r) => setTimeout(r, 20));
  await document.fonts.ready;
  await new Promise((r) => setTimeout(r, 400));
  await send(await Object.assign({}, ...files)[location.search.slice(1)]());
} catch (problem) {
  await send({ error: String(problem.stack || problem) });
}
