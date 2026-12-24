/**
 * The printed prescription. Everything that knows how the page looks is in this folder:
 * replace this file to change the page, keeping `renderPages`.
 * Coordinates are pixels on a 1545 x 1999 Letter page.
 */
import { medicineName, type Prescription, type Signature } from '../prescription';
import { strokePath } from '../signature/svg';
import { CONDENSED_FONT } from './font.generated';

export const PAGE_WIDTH = 1545;
export const PAGE_HEIGHT = 1999;

export interface RenderedPages {
  /** Class names all start with `rxp-`, so the styles can sit in the app's own document. */
  css: string;
  /** One HTML fragment per sheet. */
  pages: string[];
}

const LEFT = 155;
const RIGHT = 1389;
const ITEMS_LEFT = 172;
const ITEMS_RIGHT = 1381;
const ITEMS_TOP = 686;
const ITEMS_BOTTOM = 1610;
const PITCH = 62.4;
const ITEM_SIZE = 42;
const QUANTITY_ROOM = 190;
const LINES_PER_PAGE = Math.floor((ITEMS_BOTTOM - ITEMS_TOP) / PITCH);

const css = `
@font-face{font-family:"Rx Condensed";font-weight:900;src:url(${CONDENSED_FONT}) format("woff2")}
.rxp-page{position:relative;width:${PAGE_WIDTH}px;height:${PAGE_HEIGHT}px;overflow:hidden;background:#fff;color:#111;font-family:Arial,Helvetica,"Liberation Sans",Roboto,sans-serif;-webkit-text-size-adjust:none;text-size-adjust:none;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.rxp-text{position:absolute;height:120px;line-height:0;white-space:pre}
.rxp-text::before{content:"";display:inline-block;height:120px}
.rxp-rule{position:absolute;background:#111}
.rxp-art{position:absolute;overflow:visible}
`;

export function renderPages(rx: Prescription): RenderedPages {
  const sheets = paginate(itemLines(rx));
  return {
    css,
    pages: sheets.map((lines, i) => page(rx, lines, sheets.length > 1 ? `${i + 1} / ${sheets.length}` : '')),
  };
}

/** A complete document, for a preview frame or a phone's print service. */
export function renderDocument(rx: Prescription, width = PAGE_WIDTH): string {
  const { css: styles, pages } = renderPages(rx);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Prescription</title>
<meta name="viewport" content="width=${width}">
<style>${styles}${sheetCss(width)}html,body{margin:0;background:#fff}</style></head>
<body>${sheets(pages)}</body></html>`;
}

/** Scales the fixed-size page to a sheet `width` CSS pixels wide. */
export function sheetCss(width: number): string {
  const scale = width / PAGE_WIDTH;
  return `@page{size:letter;margin:0}
.rxp-sheet{width:${width}px;height:${Math.floor(PAGE_HEIGHT * scale)}px;overflow:hidden;break-inside:avoid}
.rxp-sheet+.rxp-sheet{break-before:page}
.rxp-sheet>.rxp-page{transform:scale(${scale});transform-origin:0 0}`;
}

export const sheets = (pages: string[]) =>
  pages.map((html) => `<div class="rxp-sheet">${html}</div>`).join('');

interface Line {
  text: string;
  quantity?: string;
}

function page(rx: Prescription, lines: Line[], pageNumber: string): string {
  const contacts = [rx.doctorEmail, rx.doctorPhone].filter(Boolean).join('   |   ');
  const sex = rx.patientSex && (rx.patientSex === 'male' ? 'Male' : 'Female');
  const ageSex = [rx.patientAge, sex].filter(Boolean).join(' / ');
  const name = rx.doctorName.toUpperCase();
  const middle = (LEFT + RIGHT) / 2;
  const block = (897 + RIGHT) / 2;
  return `<div class="rxp-page">${[
    centred(name, middle, 152, fit(name, 94, RIGHT - LEFT, 0.53), 'font-family:"Rx Condensed",sans-serif;font-weight:900'),
    centred(rx.doctorSpecialty, middle, 202, fit(rx.doctorSpecialty, 60, RIGHT - LEFT)),
    centred(rx.clinicAddress, middle, 257, fit(rx.clinicAddress, 40, RIGHT - LEFT)),
    centred(contacts, middle, 300, fit(contacts, 30, RIGHT - LEFT)),
    rule(LEFT, 314, RIGHT, 4),
    field('Name:', rx.patientName, LEFT, 930, 399),
    field('Age/Sex:', ageSex, 960, RIGHT, 399),
    field('Address:', rx.patientAddress, LEFT, 930, 485),
    field('Date:', rx.date, 960, RIGHT, 485),
    RX_SYMBOL,
    ...lines.map((line, i) => {
      const baseline = ITEMS_TOP + 30 + i * PITCH;
      return (
        text(line.text, ITEMS_LEFT, baseline, ITEM_SIZE) +
        (line.quantity ? endingAt(line.quantity, ITEMS_RIGHT, baseline, ITEM_SIZE) : '')
      );
    }),
    centred(rx.doctorName, block, 1787, fit(rx.doctorName, 36, 492), 'font-weight:700'),
    centred(rx.doctorLicence && `Lic. No. ${rx.doctorLicence}`, block, 1825, 30),
    centred(rx.doctorPtr && `PTR No. ${rx.doctorPtr}`, block, 1858, 30),
    signature(rx.signature),
    rule(897, 1870, RIGHT, 3),
    centred('Physician’s Signature', block, 1921, 28),
    text(pageNumber && `Page ${pageNumber}`, LEFT, 1921, 28),
  ].join('')}</div>`;
}

function text(value: string, x: number, baseline: number, size: number, style = ''): string {
  if (!value) return '';
  return `<div class="rxp-text" style="left:${x}px;top:${(baseline - 120).toFixed(1)}px;font-size:${size.toFixed(1)}px;${escapeHtml(style)}">${escapeHtml(value)}</div>`;
}

const centred = (value: string, x: number, baseline: number, size: number, style = '') =>
  text(value, x - 1000, baseline, size, `width:2000px;text-align:center;${style}`);

const endingAt = (value: string, x: number, baseline: number, size: number) =>
  text(value, x - 1000, baseline, size, 'width:1000px;text-align:right');

const rule = (x1: number, y: number, x2: number, thickness: number) =>
  `<div class="rxp-rule" style="left:${x1}px;top:${y - thickness / 2}px;width:${x2 - x1}px;height:${thickness}px"></div>`;

function field(label: string, value: string, x1: number, x2: number, y: number): string {
  const start = x1 + textWidth(label, 38) + 16;
  return (
    text(label, x1, y - 12, 38) +
    text(value, start + 8, y - 12, fit(value, 38, x2 - start - 8)) +
    rule(start, y, x2, 2)
  );
}

const RX_SYMBOL = `<svg class="rxp-art" xmlns="http://www.w3.org/2000/svg" style="left:102px;top:504px" width="97" height="103" viewBox="0 0 97 103"><path fill="none" stroke="#111" stroke-width="9" d="M0 4.5H38C68 4.5 68 45 38 45H14M14 4.5V78M0 78H28M34 45L92 100M92 55L46 100"/></svg>`;

function signature(ink: Signature | null): string {
  if (!ink) return '';
  const box = 'left:1051px;top:1642px';
  if (ink.kind === 'picture') {
    return `<img class="rxp-art" alt="" style="${box};width:184px;height:172px;object-fit:contain;object-position:bottom" src="${escapeHtml(ink.png)}">`;
  }
  const points = ink.strokes.flat();
  const extent = (at: 0 | 1) => points.reduce(([a, b], p) => [Math.min(a, p[at]), Math.max(b, p[at])] as const, [Infinity, -Infinity] as const);
  const [left, right] = extent(0);
  const [top, bottom] = extent(1);
  const width = Math.max(right - left, 1);
  const height = Math.max(bottom - top, 1);
  const stroke = 4 / Math.min(184 / width, 172 / height);
  return `<svg class="rxp-art" xmlns="http://www.w3.org/2000/svg" style="${box}" width="184" height="172" preserveAspectRatio="xMidYMax meet" viewBox="${left} ${top} ${width} ${height}"><path fill="none" stroke="#111" stroke-width="${stroke.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round" d="${ink.strokes.map(strokePath).join('')}"/></svg>`;
}

function itemLines(rx: Prescription): Line[][] {
  return rx.items.map((item, i) => {
    const quantity = item.quantity && `#${item.quantity}`;
    const room = ITEMS_RIGHT - ITEMS_LEFT;
    const nameRoom = room - (quantity ? Math.max(QUANTITY_ROOM, textWidth(quantity, ITEM_SIZE) + 40) : 0);
    const name = wrap(`${i + 1}. ${medicineName(item)}`, nameRoom);
    const sig = item.sig ? wrap(`Sig. ${item.sig}`, room) : [];
    return [
      ...name.map((value, n) => ({ text: value, ...(n === 0 && quantity && { quantity }) })),
      ...sig.map((value) => ({ text: value })),
    ];
  });
}

/** Keeps a medicine on one sheet when it fits, with a blank line between medicines. */
function paginate(items: Line[][]): Line[][] {
  const pages: Line[][] = [[]];
  for (const item of items) {
    let current = pages[pages.length - 1]!;
    const needed = item.length + (current.length ? 1 : 0);
    if (current.length && current.length + needed > LINES_PER_PAGE) pages.push((current = []));
    if (current.length) current.push({ text: '' });
    for (const line of item) {
      if (current.length === LINES_PER_PAGE) pages.push((current = []));
      current.push(line);
    }
  }
  return pages;
}

function wrap(value: string, room: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (let word of value.split(/\s+/)) {
    while (textWidth(word, ITEM_SIZE) > room) {
      let end = word.length;
      while (textWidth(word.slice(0, end), ITEM_SIZE) > room) end--;
      if (line) lines.push(line);
      line = '';
      lines.push(word.slice(0, end));
      word = word.slice(end);
    }
    const longer = line ? `${line} ${word}` : word;
    if (textWidth(longer, ITEM_SIZE) <= room) line = longer;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Arial widths, rounded up, because the page is laid out where no text can be measured. */
function textWidth(value: string, size: number): number {
  let ems = 0;
  for (const c of value) {
    if (/[ijlI.,:;'|!]/.test(c)) ems += 0.28;
    else if (/[frt ()\-/[\]]/.test(c)) ems += 0.34;
    else if (/[mwMW%@]/.test(c)) ems += 0.95;
    else if (/[A-Z&]/.test(c)) ems += 0.72;
    else if (c.charCodeAt(0) > 0x24f) ems += 1;
    else ems += 0.56;
  }
  return ems * size;
}

function fit(value: string, size: number, room: number, emsPerCharacter?: number): number {
  const width = emsPerCharacter ? value.length * emsPerCharacter * size : textWidth(value, size);
  return width > room ? (size * room) / width : size;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}
