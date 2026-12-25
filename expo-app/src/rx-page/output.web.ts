import { form } from '../form';
import type { Sheet } from '../prescription';
import { pagePicture } from './draw';
import { loadPages } from './loadPages';
import { fileNames, sentNames } from './names';
import { preparePrint } from './printSheets';

const TYPE = { type: 'image/png' };
/** Not every browser hands files to other apps. */
export const canSend = typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([''], 'page.png', TYPE)] });

/** Nothing made from a form that has changed or been locked away meanwhile leaves the app. */
async function unchanged<T>(making: Promise<T>): Promise<T> {
  const asked = form.get();
  const made = await making;
  if (form.get() !== asked) throw new Error('The page changed while it was being made. Please try again.');
  return made;
}

export async function printPrescription(rx: Sheet): Promise<void> {
  preparePrint(await unchanged(loadPages(rx)));
  // A picture of a signature is decoded before the print window takes its copy.
  await Promise.all(
    Array.from(document.querySelectorAll('#rx-print image'), async (image) => {
      const copy = new Image();
      copy.src = image.getAttribute('href')!;
      await copy.decode();
    }),
  ).catch(() => {
    throw new Error('The signature could not be loaded, so nothing was printed. Please try again.');
  });
  window.print();
}

/** Every page is made before any is saved, so a failure saves nothing. */
export async function makePictures(rx: Sheet): Promise<Blob[]> {
  const { pages, ink } = await loadPages(rx);
  const pictures: Blob[] = [];
  for (const page of pages) pictures.push(await pagePicture(page, ink));
  return pictures;
}

export async function savePictures(rx: Sheet): Promise<string> {
  const pictures = await unchanged(makePictures(rx));
  const names = fileNames(rx, pictures.length, 'png');
  for (const [i, picture] of pictures.entries()) {
    // Browsers drop downloads that follow each other too closely.
    if (i > 0) await new Promise((resolve) => setTimeout(resolve, 500));
    const link = document.createElement('a');
    link.download = names[i]!;
    link.href = URL.createObjectURL(picture);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  }
  return pictures.length > 1 ? `${pictures.length} pictures saved in Downloads.` : 'Picture saved in Downloads.';
}

let prepared: { rx: Sheet; files?: File[]; making: Promise<File[]> } | undefined;

/** Makes the files ahead: browsers open the share sheet only straight from a press. Returns what lets go of them. */
export function prepareSend(rx: Sheet): () => void {
  const making = makePictures(rx).then((pictures) => {
    const names = sentNames(rx, pictures.length, 'png');
    return pictures.map((picture, i) => new File([picture], names[i]!, TYPE));
  });
  const own: typeof prepared = { rx, making };
  const drop = () => {
    if (prepared === own) prepared = undefined;
  };
  prepared = own;
  making.then((files) => (own.files = files), drop);
  return drop;
}

/** Opens the phone's share sheet with every page as a picture. */
export async function sendPage(rx: Sheet): Promise<void> {
  if (prepared?.rx !== rx) prepareSend(rx);
  // Without a wait when they are ready: the share sheet opens only straight from the press.
  const files = prepared!.files ?? (await unchanged(prepared!.making));
  try {
    await navigator.share({ files });
  } catch (error) {
    const { name } = error as Error;
    // Closing the sheet without choosing is not a failure.
    if (name === 'AbortError') return;
    throw new Error(name === 'NotAllowedError' ? 'The page is ready now. Press Send again.' : 'It could not be sent from here. Save the picture and attach it instead.');
  }
}
