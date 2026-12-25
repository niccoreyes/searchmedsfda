import jsQR from 'jsqr';

import { listDate } from '../src/screens/about/listDate';
import { qrPath } from '../src/screens/about/qr';

/** Draws the path's unit squares as pixels and reads them back with a QR decoder. */
function decode(text: string) {
  const { size, path } = qrPath(text);
  const scale = 4;
  const width = size * scale;
  const pixels = new Uint8ClampedArray(width * width * 4).fill(255);
  for (const [, x, y] of path.matchAll(/M(\d+) (\d+)/g)) {
    for (let dy = 0; dy < scale; dy++) {
      for (let dx = 0; dx < scale; dx++) {
        const at = ((Number(y) * scale + dy) * width + Number(x) * scale + dx) * 4;
        pixels.fill(0, at, at + 3);
      }
    }
  }
  return jsQR(pixels, width, width)?.data;
}

test.each(['https://rxbuilder.vercel.app/', 'https://searchmedsfda.vercel.app/', 'http://localhost:4360/'])('the QR code reads %s', (address) => {
  expect(decode(address)).toBe(address);
});

test('a list version gives its date', () => {
  expect(listDate('2026.12.10.0810')).toBe('10 December 2026');
  expect(listDate('2027.1.1.0000')).toBe('1 January 2027');
  expect(listDate('custom')).toBeUndefined();
});
