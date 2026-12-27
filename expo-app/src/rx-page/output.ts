import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import { shareAsync } from 'expo-sharing';

import type { Sheet } from '../prescription';
import { fileNames, sentNames } from './names';
import type { Ask } from './PhonePage';

/** Letter paper in points. */
const LETTER = { width: 612, height: 792, margins: { top: 0, right: 0, bottom: 0, left: 0 } };

export const canSend = true;
/** The PDF is quick to make, so it waits for the press. */
export const prepareSend = (_rx: Sheet) => () => {};

/** The page on screen also makes the files, so it registers itself here. */
let page: Ask | undefined;
export const setPhonePage = (next: Ask) => {
  page = next;
};
/** Only its own: while one page gives way to another, the new one may already have registered. */
export const dropPhonePage = (old: Ask | undefined) => {
  if (page === old) page = undefined;
};
const ask: Ask = (request) => {
  if (!page) return Promise.reject(new Error('Wait for the page to appear, then try again.'));
  return page(request);
};

const printDocument = (rx: Sheet) => ask<string>({ type: 'document', rx });

export async function printPrescription(rx: Sheet): Promise<void> {
  await Print.printAsync({ html: await printDocument(rx), ...LETTER });
}

const exports = () => new Directory(Paths.cache, 'rx-export');
/** They name a patient. Removed by the next export, when the app locks and when it starts. */
export function clearExports() {
  try {
    if (exports().exists) exports().delete();
  } catch {
    // Then next time.
  }
}
/** Files wait here for the app they are shared with. */
function emptyFolder(): Directory {
  clearExports();
  const folder = exports();
  folder.create({ idempotent: true });
  return folder;
}

/** Every page is made before the first is shared, so a failure shares nothing. */
export async function savePictures(rx: Sheet): Promise<string> {
  const count = await ask<number>({ type: 'show', rx });
  const pictures: string[] = [];
  for (let i = 0; i < count; i++) pictures.push(await ask<string>({ type: 'picture', rx, page: i }));
  const folder = emptyFolder();
  const names = fileNames(rx, count, 'png');
  const files: File[] = [];
  for (const [i, picture] of pictures.entries()) {
    const file = new File(folder, names[i]!);
    file.create();
    await file.write(picture, { encoding: 'base64' });
    files.push(file);
  }
  for (const file of files) await shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png' });
  return count > 1 ? `${count} pictures ready.` : 'Picture ready.';
}

/** Opens the phone's share sheet with the pages as a PDF. */
export async function sendPage(rx: Sheet): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html: await printDocument(rx), ...LETTER });
  const file = new File(emptyFolder(), sentNames(rx, 1, 'pdf')[0]!);
  new File(uri).move(file);
  await shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
}
