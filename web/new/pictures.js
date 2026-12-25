// Starts the picture worker and tells it when to wait. The work itself is in picture-worker.js.

/**
 * onChange(id, pictures, left) runs after each picture, with the game's new state from the
 * server, or null when there turned out to be nothing to prepare.
 * onProblem(id, kind, message, left) runs when one could not be made. It is tried again the
 * next time the page opens.
 */
export function preparePictures({ onChange, onProblem }) {
  const worker = new Worker("/new/picture-worker.js");
  worker.onmessage = ({ data }) => {
    if (data.error) onProblem?.(data.id, data.kind, data.error, data.left);
    else onChange?.(data.id, data.pictures, data.left);
  };
  return {
    /** Queue whatever the server says is still to do. Returns how many pictures that is. */
    add(games) {
      const jobs = games.flatMap((g) => (g.pictures?.todo || [])
        .map((kind) => ({ id: g.id, name: g.name, kind })));
      worker.postMessage({ jobs });
      return jobs.length;
    },
    /** Call with true when a direction is pressed and false when it is let go. */
    hold(on) { worker.postMessage({ hold: on }); },
    stop() { worker.terminate(); },
  };
}
