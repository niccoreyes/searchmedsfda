import { highlightParts } from '../src/ui/highlight';
import { palettes, typeScale, type Colors } from '../src/ui/tokens';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
}

type Name = keyof Colors;
const on = (background: Name[], ...front: Name[]) => background.flatMap((b) => front.map((f): [Name, Name] => [f, b]));

/** Every pair of text and background the components use. */
const TEXT = [
  ...on(['page', 'surface', 'sunken'], 'ink', 'inkMuted', 'accent', 'danger'),
  ...on(['page', 'surface'], 'inkFaint'),
  ...on(['sunken', 'line'], 'inkButton'),
  ...on(['thumb'], 'accent'),
  ...on(['line'], 'ink', 'danger'),
  ...on(['primary', 'primaryPressed'], 'onPrimary'),
  ...on(['accentSoft'], 'accent'),
  ...on(['dangerSoft'], 'danger'),
  ...on(['warningSoft'], 'warning'),
  ...on(['successSoft'], 'success'),
  ...on(['infoSoft'], 'info'),
  ...on(['headerFrom', 'headerTo'], 'onHeader'),
  ...on(['online'], 'onOnline'),
  ...on(['count'], 'onCount'),
  ...on(['danger'], 'dangerSoft'),
  ...on(['surface'], 'warning'),
  ...on(['dangerSoft', 'successSoft', 'infoSoft', 'accentSoft'], 'ink'),
];
/** Edges and rings that show where a control is. */
const SHAPES = on(['page', 'surface', 'sunken'], 'edge', 'accent', 'focus');

describe.each(['light', 'dark'] as const)('%s colours', (scheme) => {
  const colors = palettes[scheme];
  test.each(TEXT)('%s on %s can be read', (front, back) => {
    expect(contrast(colors[front], colors[back])).toBeGreaterThanOrEqual(4.5);
  });
  test.each(SHAPES)('%s on %s can be seen', (front, back) => {
    expect(contrast(colors[front], colors[back])).toBeGreaterThanOrEqual(3);
  });
});

test('no text is smaller than 12', () => {
  const sizes = Object.values(typeScale).map((t) => parseFloat(String(t.fontSize)) * 16);
  expect(Math.min(...sizes)).toBe(12);
});

test('marks every searched word once, in the original spelling', () => {
  expect(highlightParts('Amlodipine Exforge', 'exfo AMLO')).toEqual([
    { text: 'Amlo', match: true },
    { text: 'dipine ', match: false },
    { text: 'Exfo', match: true },
    { text: 'rge', match: false },
  ]);
  expect(highlightParts('banana', 'ana')).toEqual([{ text: 'b', match: false }, { text: 'anana', match: true }]);
  expect(highlightParts('Paracetamol', '')).toEqual([{ text: 'Paracetamol', match: false }]);
  expect(highlightParts('', 'x')).toEqual([]);
});
