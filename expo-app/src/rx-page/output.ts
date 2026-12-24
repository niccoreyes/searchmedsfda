import * as Print from 'expo-print';
import { shareAsync } from 'expo-sharing';

import type { Prescription } from '../prescription';
import { capturePage } from './capture';
import { renderDocument } from './render';

/** expo-print lays pages out at 72 dots per inch: Letter is 612 x 792. */
const WIDTH = 612;
const HEIGHT = 792;
const NO_MARGINS = { top: 0, right: 0, bottom: 0, left: 0 };

export const canSharePdf = true;

export async function printPrescription(rx: Prescription): Promise<void> {
  await Print.printAsync({ html: renderDocument(rx, WIDTH), width: WIDTH, height: HEIGHT, margins: NO_MARGINS });
}

export async function savePng(_rx: Prescription): Promise<string> {
  await shareAsync(await capturePage(), { mimeType: 'image/png', UTI: 'public.png' });
  return 'Picture ready.';
}

export async function sharePdf(rx: Prescription): Promise<string> {
  const { uri } = await Print.printToFileAsync({
    html: renderDocument(rx, WIDTH),
    width: WIDTH,
    height: HEIGHT,
    margins: NO_MARGINS,
  });
  await shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
  return 'PDF ready.';
}
