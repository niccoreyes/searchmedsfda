/** Timing marks read by the comparison benchmark. */
export function onShellPainted() {
  // The second frame starts after the first one, with the app in it, has been drawn.
  requestAnimationFrame(() => requestAnimationFrame(() => performance.mark('rx-shell')));
}

export function onListReady() {
  performance.mark('rx-ready');
}
