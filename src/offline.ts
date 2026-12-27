/** Set by scripts/build.ts. The dev server leaves it undefined, so nothing is saved while developing. */
declare const __OFFLINE__: boolean | undefined;

/** Saves the whole site on this device, then calls `ready` the first time it can open without a connection. */
export function saveForOffline(ready: () => void) {
  if (typeof __OFFLINE__ === "undefined" || !("serviceWorker" in navigator)) return;
  const sw = navigator.serviceWorker, first = !sw.controller;
  sw.register("./sw.js", { updateViaCache: "none" }).then(() => sw.ready).then(() => {
    if (first) ready();
    // Ask the browser not to clear saved games when space runs low.
    void navigator.storage?.persist?.().catch(() => {});
  }).catch(() => {});
}
