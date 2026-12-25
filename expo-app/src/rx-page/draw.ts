/** Draws a laid-out page: as SVG for the screen, paper and PDF, and on a canvas for the picture. */
import { canvasOf, luminance, release, type InkPicture } from '../signature/photo';
import type { Outline } from '../signature/ink';
import { PAGE, PICTURE_SCALE, RULE_THICKNESS, SYMBOL, type Page } from './page';

export type Ink = Outline | InkPicture;

const SVG = 'http://www.w3.org/2000/svg';

function element(name: string, attributes: Record<string, string | number>, children: (Node | string)[] = []) {
  const node = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  node.append(...children);
  return node;
}

/** Typed text only ever becomes text nodes and attributes, so it cannot turn into markup. */
export function pageSvg({ texts, rules, symbolTop, signature }: Page, ink: Ink | null): SVGElement {
  const { viewBox: art } = SYMBOL;
  return element(
    'svg',
    { viewBox: `0 0 ${PAGE.width} ${PAGE.height}`, class: 'rx-page', role: 'group', 'aria-label': symbolTop === null ? 'Lab request page' : 'Prescription page', fill: '#000' },
    [
      element('rect', { width: PAGE.width, height: PAGE.height, fill: '#fff' }),
      ...rules.map(({ x, y, width }) => element('rect', { x, y, width, height: RULE_THICKNESS })),
      ...(symbolTop === null
        ? []
        : [
            element('path', {
              'fill-rule': 'evenodd',
              transform: `translate(${SYMBOL.x} ${symbolTop}) scale(${SYMBOL.width / art.width} ${SYMBOL.height / art.height}) translate(${-art.x} ${-art.y})`,
              d: SYMBOL.path,
            }),
          ]),
      ...texts.map(({ part, text, x, baseline, align, font, size }) =>
        element(
          'text',
          { 'data-part': part, x, y: baseline, 'text-anchor': align, 'font-family': font.family, 'font-weight': font.weight, 'font-size': size },
          [text],
        ),
      ),
      ...(signature && ink ? [signatureSvg(signature, ink)] : []),
    ],
  );
}

function signatureSvg(box: NonNullable<Page['signature']>, ink: Ink) {
  const place = { x: box.x, y: box.y, width: box.width, height: box.height, 'data-part': 'signature', role: 'img', 'aria-label': 'Signature' };
  if ('url' in ink) return element('image', { ...place, preserveAspectRatio: 'none', href: ink.url });
  return element('svg', { ...place, preserveAspectRatio: 'none', viewBox: `${ink.x} ${ink.y} ${ink.width} ${ink.height}` }, [
    element('path', { d: ink.path }),
  ]);
}

export const PAGE_CSS = `.rx-page{display:block;width:100%;text-rendering:geometricPrecision;letter-spacing:normal;-webkit-font-smoothing:antialiased}
.rx-page text{white-space:pre}`;

/** Prints one Letter sheet per page. A sheet is slightly short, or rounding would add empty pages. */
export const printCss = (width: string) => `@page{size:letter;margin:0}
.rx-sheet{width:${width};aspect-ratio:${PAGE.width}/${PAGE.height - 3};overflow:hidden;break-inside:avoid;break-after:page}
.rx-sheet:last-child{break-after:auto}`;

export function sheetFor(svg: Element): HTMLElement {
  const sheet = document.createElement('div');
  sheet.className = 'rx-sheet';
  sheet.append(svg);
  return sheet;
}

/** The page as a picture. Fails rather than leave out the signature. */
export async function pagePicture(page: Page, ink: Ink | null): Promise<Blob> {
  const picture = canvasOf(PAGE.width * PICTURE_SCALE, PAGE.height * PICTURE_SCALE);
  try {
    const { canvas, context } = picture;
    // Apple's browsers draw text too bold unless told otherwise, and only listen when the canvas is in the document.
    canvas.style.cssText = 'position:fixed;left:-9999px;-webkit-font-smoothing:antialiased';
    document.body.append(canvas);
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.scale(PICTURE_SCALE, PICTURE_SCALE);
    context.fillStyle = '#000';
    for (const { x, y, width } of page.rules) context.fillRect(x, y, width, RULE_THICKNESS);
    for (const { text, x, baseline, align, font, size } of page.texts) {
      context.font = `${font.weight} ${size}px "${font.family}"`;
      context.textAlign = align === 'middle' ? 'center' : align;
      context.fillText(text, x, baseline);
    }
    if (page.symbolTop !== null) drawSymbol(context, page.symbolTop);
    if (page.signature && ink) {
      drawInk(context, page.signature, ink);
      if (!inkArrived(canvas, page.signature, ink)) throw new Error('The signature did not appear in the picture. Please try again.');
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('The picture could not be made. Please try again.');
    return blob;
  } finally {
    picture.canvas.remove();
    release(picture);
  }
}

function drawSymbol(context: CanvasRenderingContext2D, top: number) {
  const { viewBox: art } = SYMBOL;
  context.save();
  context.translate(SYMBOL.x, top);
  context.scale(SYMBOL.width / art.width, SYMBOL.height / art.height);
  context.translate(-art.x, -art.y);
  context.fill(new Path2D(SYMBOL.path), 'evenodd');
  context.restore();
}

function drawInk(context: CanvasRenderingContext2D, box: NonNullable<Page['signature']>, ink: Ink) {
  if ('url' in ink) {
    context.drawImage(ink.image, box.x, box.y, box.width, box.height);
    return;
  }
  context.save();
  context.translate(box.x, box.y);
  context.scale(box.width / ink.width, box.height / ink.height);
  context.translate(-ink.x, -ink.y);
  context.fill(new Path2D(ink.path));
  context.restore();
}

/** Compares the finished picture with the signature drawn on its own. */
function inkArrived(picture: HTMLCanvasElement, box: NonNullable<Page['signature']>, ink: Ink): boolean {
  const { width, height } = box;
  const alone = canvasOf(width * PICTURE_SCALE, height * PICTURE_SCALE);
  alone.context.fillStyle = '#fff';
  alone.context.fillRect(0, 0, alone.canvas.width, alone.canvas.height);
  alone.context.fillStyle = '#000';
  alone.context.scale(PICTURE_SCALE, PICTURE_SCALE);
  drawInk(alone.context, { x: 0, y: 0, width, height }, ink);
  const pixels = (source: HTMLCanvasElement, x: number, y: number) => {
    const small = canvasOf(width, height);
    small.context.drawImage(source, x, y, alone.canvas.width, alone.canvas.height, 0, 0, width, height);
    const { data } = small.context.getImageData(0, 0, width, height);
    release(small);
    return data;
  };
  const wanted = pixels(alone.canvas, 0, 0);
  const found = pixels(picture, box.x * PICTURE_SCALE, box.y * PICTURE_SCALE);
  release(alone);
  let expected = 0;
  let present = 0;
  for (let i = 0; i < wanted.length; i += 4) {
    const level = luminance(wanted, i);
    if (level >= 160) continue;
    expected++;
    if (found[i + 3]! > 0 && luminance(found, i) < level + 60) present++;
  }
  return expected > 0 && present / expected > 0.9;
}
