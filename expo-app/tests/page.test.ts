import { layOut, type Measure } from '../src/rx-page/layout';
import { SIGNATURE } from '../src/rx-page/page';
import { blankPrescription, type InkPoint, type Prescription, type PrescriptionItem } from '../src/prescription';
import { fitSketch, isTooSmall, outline, signatureOutline } from '../src/signature/ink';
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

test('prints the day to come back once, and not where the notes already say it', () => {
  const items = [medicine({ generic: 'A' })];
  const labs = { kind: 'labs' as const, tests: [{ key: 't', test: 'cbc', name: 'CBC', codes: [], preparation: '', optional: false }] };
  const lines = (fields: Partial<Prescription>, sheet: object = {}) =>
    layOut({ ...rx({ followUp: '2026-02-14', ...fields }), ...sheet }, INK, measure).flatMap((page) => page.texts).filter((mark) => mark.part === 'line').map((mark) => mark.text);
  expect(lines({ items })).toEqual(['A', 'Follow-up: 02/14/2026']);
  expect(lines({ items, notes: 'Drink water.' })).toEqual(['A', 'Notes: Drink water.', 'Follow-up: 02/14/2026']);
  expect(lines({ items, notes: 'Follow up after 2 weeks.' })).toEqual(['A', 'Notes: Follow up after 2 weeks.']);
  expect(lines({ items, notes: 'Follow up after 1 week.' })).toContain('Follow-up: 02/14/2026');
  // February or March: the page says which one was chosen.
  expect(lines({ items, notes: 'Follow up 2/3/2026', date: '2026-01-31', followUp: '2026-03-02' })).toContain('Follow-up: 03/02/2026');
  expect(lines({ items, followUp: undefined })).toEqual(['A']);
  expect(lines({ items: [] }, labs)).toContain('Follow-up: 02/14/2026');
  expect(lines({ items }, labs)).not.toContain('Follow-up: 02/14/2026');
});

test('a clinic name moves everything under it down, and nothing at the foot', () => {
  const [without] = layOut(rx({ doctorName: 'A' }), INK, measure);
  const [with_] = layOut(rx({ doctorName: 'A', clinicName: 'Example Clinic' }), INK, measure);
  const baseline = (page: typeof without, text: string) => page!.texts.find((mark) => mark.text === text)!.baseline;
  expect(baseline(with_, 'Name:') - baseline(without, 'Name:')).toBe(42);
  expect(with_!.symbolTop! - without!.symbolTop!).toBe(42);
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

test('turning the phone and back keeps the whole drawing at its size', () => {
  const tall = { width: 358, height: 600 };
  const wide = { width: 700, height: 160 };
  const high = wave.map(([x, y, ms]): InkPoint => [x, y * 4 - 100, ms]);
  const height = (strokes: InkPoint[][]) => Math.max(...strokes[0]!.map(([, y]) => y)) - Math.min(...strokes[0]!.map(([, y]) => y));
  let sketch = { ...tall, strokes: [high], shrunk: 1 };
  for (let turn = 0; turn < 3; turn++) {
    sketch = fitSketch(sketch, wide);
    for (const [x, y] of sketch.strokes[0]!) expect(x >= 0 && x <= wide.width && y >= 0 && y <= wide.height).toBe(true);
    sketch = fitSketch(sketch, tall);
  }
  expect(height(sketch.strokes)).toBeCloseTo(height([high]));
  expect(fitSketch(sketch, tall)).toBe(sketch);
  const fits = fitSketch({ ...tall, strokes: [wave], shrunk: 1 }, wide);
  expect(height(fits.strokes)).toBeCloseTo(height([wave]));
});

test('strokes survive being saved as a drawing', () => {
  const drawing = { kind: 'strokes', width: 358, height: 560, strokes: [wave] } as const;
  expect(svgToStrokes(strokesToSvg({ ...drawing, strokes: [wave] }))).toEqual(drawing);
});

describe('a lab request', () => {
  const lab = (name: string, preparation = '', optional = false) => ({ key: String(id++), test: '', name, codes: [], preparation, optional });
  const request = (fields: Partial<Prescription>) => layOut({ ...rx(fields), kind: 'labs' }, INK, measure);
  const linesOf = (pages: ReturnType<typeof request>) => pages.map((page) => page.texts.filter((mark) => mark.part === 'line'));

  test('has one test per line under its own title, and no medicines or symbol', () => {
    const pages = request({ items: [medicine({ generic: 'Drug' })], notes: 'For the medicines', testNotes: 'For the tests', tests: [lab('CBC'), lab('FBS', 'Fast for 8 hours.', true)] });
    expect(pages).toHaveLength(1);
    expect(pages[0]!.symbolTop).toBeNull();
    expect(linesOf(pages)[0]!.map((mark) => mark.text)).toEqual(['Request for', 'CBC', 'FBS (Optional)', 'Notes: For the tests']);
  });

  test('prints the preparation when asked, once for tests that share it', () => {
    const tests = [lab('FBS', 'Fast.'), lab('CBC'), lab('Lipid', 'Fast.')];
    const all = linesOf(request({ tests, printPreparation: true }))[0]!.map((mark) => mark.text);
    expect(all.slice(-2)).toEqual(['Patient preparation', 'FBS, Lipid: Fast.']);
  });

  test('words the preparation for the patient on the paper', () => {
    const tests = [lab('UA', 'First morning or midstream clean-catch urine. After menstruation, wait 3 full days.')];
    const printed = (patientSex: 'male' | 'female') => linesOf(request({ tests, printPreparation: true, patientSex }))[0]!.map((mark) => mark.text).join(' ');
    expect(printed('male')).toContain('clean-catch urine.');
    expect(printed('male')).not.toContain('menstruation');
    expect(printed('female')).toContain('menstruation');
  });

  test('uses two columns, then more sheets, and never loses a test or meets the signature', () => {
    for (const count of [14, 30, 80]) {
      const tests = Array.from({ length: count }, (_, i) => lab(`Test${i}`, i % 3 ? '' : `Prepare${i} in this way.`));
      const pages = request({ tests, printPreparation: true, testNotes: 'Note' });
      const lines = linesOf(pages);
      const top = pages[0]!.signature!.y + pages[0]!.signature!.height - SIGNATURE.maxHeight;
      for (const mark of lines.flat()) expect(mark.baseline).toBeLessThan(top);
      const text = lines.flat().map((mark) => mark.text);
      expect(text.filter((line) => /^Test\d+$/.test(line))).toHaveLength(count);
      expect(text.join(' ').match(/Prepare\d+/g)).toHaveLength(Math.ceil(count / 3));
      for (const page of lines) {
        const places = page.map((mark) => `${mark.x} ${mark.baseline}`);
        expect(new Set(places).size).toBe(places.length);
      }
    }
  });
});
