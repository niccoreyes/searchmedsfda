/** Phones make the picture from the preview on screen, so the preview registers itself here. */
let capture: (() => Promise<string>) | undefined;

export const setPageCapture = (next: typeof capture) => {
  capture = next;
};

export function capturePage(): Promise<string> {
  if (!capture) throw new Error('Wait for the page to appear, then try again.');
  return capture();
}
