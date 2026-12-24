import { layOut, type Measure } from '../src/rx-page/layout';
import { SIGNATURE } from '../src/rx-page/page';
import { blankPrescription, type InkPoint, type Prescription, type PrescriptionItem } from '../src/prescription';
import { fitDrawing, isTooSmall, outline, signatureOutline } from '../src/signature/ink';
import { strokesToSvg, svgToStrokes } from '../src/signature/svg';

/** Every character half as wide as the text is high. */
const measure: Measure = (text, _font, size) => (text.length * size) / 2;
const INK = { width: 300, height: 100 };

let id = 0;
const medicine = (fields: Partial<PrescriptionItem>): PrescriptionItem => ({
  key: String(id++), reg: '', generic: '', brand: '', strength: '', form: '', quantity: '', sig: '', ...fields,
});
const rx = (fields: Partial<Prescription>): Prescription => ({ ...blankPrescription(() => String(id++)), date: '2026-01-31', ...fields });
const texts = (fields: Partial<Prescription>) => layOut(rx(fields), INK, measure).flatMap((page) => page.texts);
const words = (fields: Partial<Prescription>, part: string) => texts(fields).filter((mark) => mark.part === part).map((mark) => mark.text);

test('fills in the page as the doctor typed it', () => {
  const fields = {
    doctorName: ' Juan Dela Cruz, MD ', doctorLicence: '0000001', doctorPtr: '0000002', doctorS2: 'S2-01',
    patientName: 'Maria Santos', patientAge: '34', patientSex: 'female' as const, notes: 'Return in a week.',
    items: [medicine({ generic: 'Paracetamol', brand: 'Sample', strength: '500 mg', form: 'tab', quantity: '10', sig: 'Take 1 tab' })],
  };
  expect(words(fields, 'header')).toEqual(['JUAN DELA CRUZ, MD']);
  expect(words(fields, 'patient')).toEqual(['Maria Santos', '34 / F', '01/31/2026']);
  expect(words(fields, 'licence')).toEqual(['LIC NO:  0000001', 'PTR: 0000002', 'S2: S2-01']);
  expect(words(fields, 'line')).toEqual(['Paracetamol (Sample) 500 mg tab', 'Sig. Take 1 tab', 'Notes: Return in a week.']);
  expect(words(fields, 'quantity')).toEqual(['#10']);
  expect(words({ items: [medicine({ generic: 'A', quantity: '#5' }), medicine({})] }, 'quantity')).toEqual(['#5']);
});

test('a clinic name moves everything under it down, and nothing at the foot', () => {
  const [without] = layOut(rx({ doctorName: 'A' }), INK, measure);
  const [with_] = layOut(rx({ doctorName: 'A', clinicName: 'Example Clinic' }), INK, measure);
  const baseline = (page: typeof without, text: string) => page!.texts.find((mark) => mark.text === text)!.baseline;
  expect(baseline(with_, 'Name:') - baseline(without, 'Name:')).toBe(42);
  expect(with_!.symbolTop - without!.symbolTop).toBe(42);
  expect(baseline(with_, 'Signature')).toBe(baseline(without, 'Signature'));
  expect(with_!.signature).toEqual(without!.signature);
});

test('long values shrink, and a long address takes two lines', () => {
  const doctorName = 'Long Name '.repeat(12).trim();
  const patientAddress = 'Unit 1203 Sample Tower, 45 Halimbawa Street, Quezon City 1100';
  const all = texts({ doctorName, patientAddress });
  const name = all.find((mark) => mark.part === 'header')!;
  expect(measure(name.text, name.font, name.size)).toBeLessThanOrEqual(1234);
  const address = all.filter((mark) => mark.part === 'patient').slice(0, 2);
  expect(address.map((mark) => mark.text).join(' ')).toBe(patientAddress);
  expect(address[1]!.baseline - address[0]!.baseline).toBe(29);
});

test('continues on more sheets with every word, clear of the signature', () => {
  const items = Array.from({ length: 12 }, (_, i) => medicine({ generic: `Drug${i}`, quantity: '1', sig: `Sig${i} take one after meals for a week` }));
  items.push(medicine({ generic: 'Taper', sig: Array.from({ length: 300 }, (_, i) => `step${i}`).join(' ') }));
  const pages = layOut(rx({ items, doctorName: 'A', doctorLicence: '1' }), INK, measure);
  expect(pages.length).toBeGreaterThan(2);
  const lines = pages.map((page) => page.texts.filter((mark) => mark.part === 'line'));
  for (const [i, page] of pages.entries()) {
    expect(page.texts.find((mark) => mark.part === 'number')!.text).toBe(`Page ${i + 1} of ${pages.length}`);
    expect(page.texts.some((mark) => mark.text === 'Name:')).toBe(true);
    const top = page.signature!.y + page.signature!.height - SIGNATURE.maxHeight;
    for (const line of lines[i]!) expect(line.baseline).toBeLessThan(top);
  }
  const all = lines.flat().map((line) => line.text).join(' ');
  expect(all.match(/step\d+/g)).toHaveLength(300);
  expect(all).toContain('Taper (continued)');
  for (let i = 0; i < 12; i++) expect(lines.filter((page) => page.some((line) => new RegExp(`Drug${i}$|Sig${i} `).test(line.text)))).toHaveLength(1);
});

test('without a signature the page has none', () => {
  expect(layOut(rx({}), null, measure)[0]!.signature).toBeNull();
});

const wave: InkPoint[] = Array.from({ length: 40 }, (_, i) => [50 + i * 4, 100 + 40 * Math.sin(i / 4), i * 16]);

test('a dot is no signature', () => {
  expect(isTooSmall([])).toBe(true);
  expect(isTooSmall([[[50, 50, 0], [54, 53, 20]]])).toBe(true);
  expect(isTooSmall([wave])).toBe(false);
});

test('the outline surrounds the strokes, and the pen is wider for a large drawing', () => {
  const box = outline([wave]);
  expect(box.x).toBeLessThan(50);
  expect(box.x + box.width).toBeGreaterThan(206);
  expect(box.path).not.toMatch(/NaN|Infinity/);
  const large = wave.map(([x, y, ms]): InkPoint => [x * 4, y * 4, ms]);
  const share = (strokes: InkPoint[][]) => signatureOutline({ width: 1, height: 1, strokes }).width / (Math.max(...strokes[0]!.map(([x]) => x)) - Math.min(...strokes[0]!.map(([x]) => x)));
  expect(share([large])).toBeCloseTo(share([wave]), 1);
});

test('turning the phone keeps the whole drawing and its shape', () => {
  const turned = fitDrawing({ width: 300, height: 600, strokes: [wave] }, { width: 600, height: 200 });
  expect(turned).toMatchObject({ width: 600, height: 200 });
  const [first, last] = [turned.strokes[0]![0]!, turned.strokes[0]![39]!];
  expect(last[0] - first[0]).toBeCloseTo((206 - 50) / 3);
  for (const [x, y] of turned.strokes[0]!) expect(x >= 0 && x <= 600 && y >= 0 && y <= 200).toBe(true);
});

test('strokes survive being saved as a drawing', () => {
  const drawing = { kind: 'strokes', width: 358, height: 560, strokes: [wave] } as const;
  expect(svgToStrokes(strokesToSvg({ ...drawing, strokes: [wave] }))).toEqual(drawing);
});
