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

// What the server calls things, at the start of its errors.
const WORDS = {
  steam_api_key: "the Steam key", steamgriddb_key: "the SteamGridDB key", steam_id: "the Steam ID",
  scan_roots: "the folder", extra_game_dirs: "the folder", port: "the port", target: "the path or link",
  steam_appid: "the app ID", name: "the name", arguments: "the arguments", needs: "it needs",
};

/** An error of the server as a sentence. It writes them for the middle of a line. */
export function sentence(text) {
  const said = text.replace(/^\w+/, (first) => WORDS[first] || first);
  return `${said[0].toUpperCase()}${said.slice(1)}${/[.!?]$/.test(said) ? "" : "."}`;
}
