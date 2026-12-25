/** From a prescription to finished pages. Runs in browsers, and on phones inside the app's web view. */
import type { Prescription, Signature } from '../prescription';
import { signatureOutline } from '../signature/ink';
import { findInk } from '../signature/photo';
import type { Ink } from './draw';
import type { FontFile } from './fonts';
import { layOut, type Measure } from './layout';
import type { Page } from './page';

/** Makes the fonts ready for use. Nothing may be measured or drawn before. */
export async function addFonts(fonts: (Pick<FontFile, 'family' | 'weight' | 'range'> & { bytes: ArrayBuffer })[]) {
  const faces = await Promise.all(
    fonts.map(({ family, weight, range, bytes }) => new FontFace(family, bytes, { weight, unicodeRange: range }).load()),
  );
  for (const face of faces) document.fonts.add(face);
}

let context: CanvasRenderingContext2D | undefined;
const measure: Measure = (text, { family, weight }, size) => {
  context ??= document.createElement('canvas').getContext('2d')!;
  context.font = `${weight} ${size}px "${family}"`;
  return context.measureText(text).width;
};

let lastInk: { signature: Signature; ink: Ink } | undefined;

async function inkOf(signature: Signature): Promise<Ink> {
  if (lastInk?.signature === signature) return lastInk.ink;
  const unreadable = () => new Error('Your saved signature could not be read. Please sign again.');
  let ink: Ink | null;
  if (signature.kind === 'strokes') ink = signatureOutline(signature);
  else
    ink = await findInk(signature.png).catch(() => {
      throw unreadable();
    });
  if (!ink?.width || !ink.height) throw unreadable();
  lastInk = { signature, ink };
  return ink;
}

/** The same without waiting. Nothing when the signature has not been read yet. Fonts must be ready. */
export function finishPagesNow(rx: Prescription): FinishedPages | undefined {
  if (rx.signature && lastInk?.signature !== rx.signature) return undefined;
  const ink = rx.signature ? lastInk!.ink : null;
  return { pages: layOut(rx, ink, measure), ink };
}

export interface FinishedPages {
  pages: Page[];
  ink: Ink | null;
}

/** Fails when there is a signature that cannot be drawn, so no page goes out without it by accident. */
export async function finishPages(rx: Prescription): Promise<FinishedPages> {
  const ink = rx.signature && (await inkOf(rx.signature));
  return { pages: layOut(rx, ink, measure), ink };
}
