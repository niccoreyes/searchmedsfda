/**
 * Finds the ink in a photo or an earlier signature. Uses a canvas, so on phones it runs in the
 * app's web view.
 */
import { PICTURE_SCALE, SIGNATURE } from '../rx-page/page';

export interface InkPicture {
  /** A see-through PNG as a data address. */
  url: string;
  width: number;
  height: number;
  image: HTMLImageElement;
}

type Canvas = { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D };

export function canvasOf(width: number, height: number): Canvas {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, context: canvas.getContext('2d', { willReadFrequently: true })! };
}

/** iPhones limit the memory of all canvases together, so give it back at once. */
export function release({ canvas }: Canvas) {
  canvas.width = 0;
  canvas.height = 0;
}

export async function loadImage(source: string): Promise<HTMLImageElement> {
  const image = new Image();
  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(new Error('The picture could not be read.'));
    image.src = source;
  });
  return image;
}

export const luminance = (pixels: Uint8ClampedArray, i: number) => 0.299 * pixels[i]! + 0.587 * pixels[i + 1]! + 0.114 * pixels[i + 2]!;

/** Makes the paper see-through, judging each part of the photo by its own light. */
function removePaper(pixels: Uint8ClampedArray, width: number, height: number) {
  let [left, top, right, bottom, opaque] = [width, height, -1, -1, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3]! > 200) {
        opaque++;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  }
  // Ink without paper covers little of the space around it; a photo fills it.
  if (!opaque || opaque < (right - left + 1) * (bottom - top + 1) * 0.6) return;

  const tile = Math.max(24, Math.round(width / 20));
  for (let tileTop = 0; tileTop < height; tileTop += tile) {
    for (let tileLeft = 0; tileLeft < width; tileLeft += tile) {
      const inTile = (use: (i: number) => void) => {
        for (let y = tileTop; y < Math.min(tileTop + tile, height); y++) {
          for (let x = tileLeft; x < Math.min(tileLeft + tile, width); x++) use((y * width + x) * 4);
        }
      };
      const levels: number[] = [];
      inTile((i) => {
        if (pixels[i + 3]! > 200) levels.push(luminance(pixels, i));
      });
      if (!levels.length) continue;
      levels.sort((a, b) => a - b);
      const paper = levels[Math.floor(levels.length * 0.8)]!;
      // Too dark to be paper.
      if (paper < 110) continue;
      inTile((i) => {
        const keep = Math.max(0, Math.min(1, (paper * 0.85 - luminance(pixels, i)) / (paper * 0.2)));
        pixels[i + 3] = Math.round(pixels[i + 3]! * keep);
      });
    }
  }
}

/** Enlarges ink that is smaller than its place on the picture and firms up its edges. */
function enlarge(ink: Canvas): Canvas {
  const { width, height } = ink.canvas;
  const scale = Math.min((SIGNATURE.maxWidth * PICTURE_SCALE) / width, (SIGNATURE.maxHeight * PICTURE_SCALE) / height, 6);
  if (scale < 1.05) return ink;
  const large = canvasOf(Math.round(width * scale), Math.round(height * scale));
  large.context.imageSmoothingQuality = 'high';
  large.context.drawImage(ink.canvas, 0, 0, large.canvas.width, large.canvas.height);
  const image = large.context.getImageData(0, 0, large.canvas.width, large.canvas.height);
  // The soft edge is about `scale` pixels wide; make it about one. Clear stays clear and full stays full.
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = ((image.data[i]! / 255 - 0.4) * scale + 0.4) * 255;
  large.context.putImageData(image, 0, 0);
  release(ink);
  return large;
}

/** Cuts a picture down to its ink, without the paper. Gives nothing when there is no usable ink. */
export async function findInk(source: string): Promise<InkPicture | null> {
  const original = await loadImage(source);
  const scale = Math.min(1, 1200 / Math.max(original.width, original.height));
  const width = Math.max(1, Math.round(original.width * scale));
  const height = Math.max(1, Math.round(original.height * scale));
  const work = canvasOf(width, height);
  work.context.drawImage(original, 0, 0, width, height);
  const image = work.context.getImageData(0, 0, width, height);
  removePaper(image.data, width, height);

  const columns = new Uint32Array(width);
  const rows = new Uint32Array(height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (image.data[(y * width + x) * 4 + 3]! > 40) {
        columns[x]!++;
        rows[y]!++;
      }
    }
  }
  // A single stray pixel in a row or column does not count.
  const used = (count: number) => count > 1;
  const left = columns.findIndex(used);
  const top = rows.findIndex(used);
  const inkWidth = columns.findLastIndex(used) - left + 1;
  const inkHeight = rows.findLastIndex(used) - top + 1;
  // Neither does a dot or an accidental tap.
  if (left < 0 || top < 0 || inkWidth + inkHeight < Math.max(width, height) * 0.06 || Math.max(inkWidth, inkHeight) < 20) {
    release(work);
    return null;
  }

  // Pale ink is darkened to stay readable on the page.
  for (let i = 0; i < image.data.length; i += 4) {
    const level = luminance(image.data, i);
    if (level > 110) for (let channel = 0; channel < 3; channel++) image.data[i + channel]! *= 110 / level;
  }
  work.context.putImageData(image, 0, 0);

  const cut = canvasOf(inkWidth, inkHeight);
  cut.context.drawImage(work.canvas, left, top, inkWidth, inkHeight, 0, 0, inkWidth, inkHeight);
  release(work);
  const finished = enlarge(cut);
  const url = finished.canvas.toDataURL('image/png');
  release(finished);
  if (!url.startsWith('data:image/png')) throw new Error('The signature could not be kept.');
  const result = await loadImage(url);
  await result.decode();
  return { url, width: result.width, height: result.height, image: result };
}
