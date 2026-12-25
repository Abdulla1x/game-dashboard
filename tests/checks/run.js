// Runs the check named in the address and sends back what it found.

import * as groups from "/checks/groups.js";
import * as moving from "/checks/moving.js";
import * as speed from "/checks/speed.js";
import * as typing from "/checks/typing.js";

const send = (result) => fetch("/result", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(result),
});
addEventListener("error", (event) => send({ error: `${event.message} ${event.error?.stack}` }));
addEventListener("unhandledrejection", (event) => send({ error: String(event.reason?.stack) }));

while (!document.documentElement.dataset.ready) await new Promise((r) => setTimeout(r, 20));
await document.fonts.ready;
await new Promise((r) => setTimeout(r, 400));
try {
  await send(await { ...groups, ...moving, ...speed, ...typing }[location.search.slice(1)]());
} catch (problem) {
  await send({ error: String(problem.stack || problem) });
}
