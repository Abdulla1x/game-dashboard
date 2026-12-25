// One way to ask the server for something. Never throws: a screen needs words, not an error.

/** Returns { said } with the answer, or { problem } in words. Without a body it only asks. */
export async function ask(route, body, options = {}) {
  let problem = "The dashboard is not answering.";
  try {
    const answer = await fetch(route, body && {
      method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" },
      ...options,
    });
    const said = await answer.json();
    if (answer.ok) return { said };
    problem = said.error || problem;
  } catch (error) {
    console.warn(error);
  }
  return { problem };
}
