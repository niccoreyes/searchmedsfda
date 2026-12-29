import { suited } from '../labs/suited';
import { today } from '../dates';
import { followUpsIn } from '../followUp';
import { DEMO_MARK, testLine, type PrescriptionItem, type RequestedTest, type Sheet } from '../prescription';
import { FONT, SIGNATURE, type Box, type Font, type Page, type TextMark } from './page';

/** Width of `text` in page pixels. */
export type Measure = (text: string, font: Font, size: number) => number;

const BODY = { size: 43.8, pitch: 62.4, left: 172, right: 1381, firstBaseline: 719 };
const WIDTH = BODY.right - BODY.left;
/** Everything under the clinic's name moves down by this much when there is one. */
const CLINIC_SHIFT = 42;
/** On a lab request the tests start higher, because there is no symbol above them. */
const LABS = { title: 595, firstBaseline: 668, pitch: 62.4, column: { gap: 40 }, indent: 34, small: [{ size: 32, pitch: 43 }, { size: 27, pitch: 36 }] };

interface Line {
  text?: string;
  quantity?: string;
}
/** A line of a lab request under its tests, `above` pixels below the line before it. */
interface Small {
  text: string;
  size: number;
  above: number;
  bold?: boolean;
}
interface Block {
  title: string;
  lines: Line[];
}

/** Places the prescription on one or more sheets. `signature` is only the size of its ink. */
export function layOut(rx: Sheet, signature: { width: number; height: number } | null, measure: Measure): Page[] {
  const data = trimmed(rx);
  const { wrap, fitSize, splitInTwo } = textTools(measure);
  const shift = data.clinicName ? CLINIC_SHIFT : 0;
  const foot = signatureBlock(data);
  // The last line stays clear of the tallest possible signature.
  const lastBaseline = foot.bottom - SIGNATURE.maxHeight - 30;
  // Written once: not under notes that say this day and no other, and on the prescription if there is one.
  const followUp = data.followUp && (data.kind === 'labs') === !data.items.length && followUpsIn(data.kind === 'labs' ? data.testNotes : data.notes, data.date).join() !== data.followUp ? `Follow-up: ${printedDate(data.followUp)}` : '';
  const bodies = data.kind === 'labs' ? labPages() : rxBodies();
  return bodies.map((body, index) => ({
    texts: [
      ...(data.demo ? demoTexts() : []),
      ...headerTexts(),
      ...footerTexts(),
      ...body,
      ...(bodies.length > 1
        ? [{ part: 'number', text: `Page ${index + 1} of ${bodies.length}`, x: 155, baseline: 1921, align: 'start', font: FONT.sans, size: 28 } as const]
        : []),
    ],
    rules: [
      { x: 155, y: 314 + shift, width: 1234 },
      { x: 312, y: 399 + shift, width: 715 },
      { x: 1188, y: 399 + shift, width: 201 },
      { x: 312, y: 485 + shift, width: 715 },
      { x: 1188, y: 485 + shift, width: 201 },
      { x: 897, y: 1869, width: 492 },
    ],
    symbolTop: data.kind === 'labs' ? null : 503 + shift,
    signature: signature && signatureBox(signature, foot.bottom),
  }));

  function rxBodies(): TextMark[][] {
    const firstBaseline = BODY.firstBaseline + shift;
    const capacity = Math.floor((lastBaseline - firstBaseline) / BODY.pitch) + 1;
    const blocks = data.items.map(medicineBlock).filter(({ lines }) => lines.some((line) => line.text || line.quantity));
    if (data.notes) blocks.push({ title: 'Notes', lines: wrap(`Notes: ${data.notes}`, WIDTH).map((text) => ({ text })) });
    if (followUp) blocks.push({ title: 'Follow-up', lines: [{ text: followUp }] });
    return paginate(blocks, capacity).map((lines) =>
      lines.flatMap(({ text, quantity, row }): TextMark[] => {
        const mark = { baseline: firstBaseline + row * BODY.pitch, font: FONT.body, size: BODY.size };
        return [
          ...(text ? [{ ...mark, part: 'line', text, x: BODY.left, align: 'start' } as const] : []),
          ...(quantity ? [{ ...mark, part: 'quantity', text: quantity, x: BODY.right, align: 'end' } as const] : []),
        ];
      }),
    );
  }

  /** The preparation is set smaller when that saves a sheet. */
  function labPages(): TextMark[][] {
    const [normal, smaller] = LABS.small.map(labBodies);
    return smaller!.length < normal!.length ? smaller! : normal!;
  }

  /** "Request for", then one test per line. A long list stands in two columns before it needs another sheet. */
  function labBodies(small: { size: number; pitch: number }): TextMark[][] {
    const top = LABS.firstBaseline + shift;
    const tests = data.tests.filter((test) => test.name);
    const rows = Math.floor((lastBaseline - top) / LABS.pitch) + 1;
    const after = afterTests(data.printPreparation ? tests : [], small);
    const tall = (lines: Small[]) => lines.reduce((sum, line) => sum + line.above, 0);

    const linesIn = (width: number) =>
      tests.map((test) => {
        const [first = '', ...more] = wrap(testLine(test), width, width);
        // Wrapped again with less room, so that what continues can stand a little to the right.
        const rest = more.length ? wrap(more.join(' '), width - LABS.indent) : [];
        return [{ text: first, indent: 0 }, ...rest.map((text) => ({ text, indent: LABS.indent }))];
      });
    const half = (WIDTH - LABS.column.gap) / 2;
    const one = linesIn(WIDTH);
    const fitsOne = one.flat().length * LABS.pitch + tall(after) <= rows * LABS.pitch;
    const columns = fitsOne ? 1 : 2;
    const blocks = fitsOne ? one : linesIn(half);
    // Fills a page as evenly as it can, so that the second column is not left almost empty.
    const total = blocks.flat().length;
    const balanced = columns === 2 && total <= rows * 2 ? Math.ceil(total / 2) : rows;

    const pages: TextMark[][] = [];
    let column = columns;
    let row = 0;
    let lowest = 0;
    const nextColumn = () => {
      row = 0;
      if (column < columns - 1) column++;
      else {
        column = 0;
        lowest = 0;
        pages.push([{ part: 'line', text: pages.length ? 'Request for (continued)' : 'Request for', x: BODY.left, baseline: LABS.title + shift, align: 'start', font: FONT.bold, size: BODY.size }]);
      }
    };
    nextColumn();
    for (const lines of blocks) {
      const limit = columns === 2 && column === 0 ? balanced : rows;
      if (row && (row >= limit || row + lines.length > rows)) nextColumn();
      for (const { text, indent } of lines) {
        pages.at(-1)!.push({ part: 'line', text, x: BODY.left + indent + column * (half + LABS.column.gap), baseline: top + row * LABS.pitch, align: 'start', font: FONT.body, size: BODY.size });
        lowest = Math.max(lowest, row);
        row++;
      }
    }
    // Notes and preparation go under the longer column, over the whole width.
    let baseline = blocks.length ? top + lowest * LABS.pitch : top - LABS.pitch;
    for (const line of after) {
      if (baseline + line.above > lastBaseline) {
        column = columns;
        nextColumn();
        baseline = top - LABS.pitch;
      }
      baseline += line.above;
      pages.at(-1)!.push({ part: 'line', text: line.text, x: BODY.left, baseline, align: 'start', font: line.bold ? FONT.bold : FONT.body, size: line.size });
    }
    return pages;
  }

  function afterTests(prepared: RequestedTest[], { size, pitch }: { size: number; pitch: number }): Small[] {
    const lines: Small[] = [];
    if (data.testNotes) {
      wrap(`Notes: ${data.testNotes}`, WIDTH).forEach((text, i) => lines.push({ text, size: BODY.size, above: LABS.pitch * (i ? 1 : 1.5) }));
    }
    if (followUp) lines.push({ text: followUp, size: BODY.size, above: LABS.pitch * (lines.length ? 1 : 1.5) });
    // Tests with the same preparation share one line.
    const shared = new Map<string, string[]>();
    for (const test of prepared) {
      const { name } = test;
      const preparation = suited(test.preparation, data);
      if (preparation) shared.set(preparation, [...(shared.get(preparation) ?? []), name]);
    }
    if (shared.size) lines.push({ text: 'Patient preparation', size, above: pitch * 2, bold: true });
    for (const [preparation, names] of shared) {
      for (const text of wrap(`${names.join(', ')}: ${preparation}`, WIDTH, WIDTH, size)) lines.push({ text, size, above: pitch });
    }
    return lines;
  }

  /** Where neither a cut nor a fold takes it off. */
  function demoTexts(): TextMark[] {
    return [62, 1975].map((baseline) => ({ part: 'demo', text: DEMO_MARK, x: 772, baseline, align: 'middle', font: FONT.bold, size: 46 }));
  }

  function headerTexts(): TextMark[] {
    const label = (text: string, x: number, baseline: number): TextMark => ({
      part: 'label', text, x, baseline: baseline + shift, align: 'start', font: FONT.bold, size: 28.5,
    });
    const centred = (text: string, baseline: number, font: Font, size: number): TextMark[] =>
      text ? [{ part: 'header', text, x: 772, baseline, align: 'middle', font, size: fitSize(text, font, size, 1234) }] : [];
    const sex = { male: 'M', female: 'F', '': '' }[data.patientSex];
    return [
      ...centred(data.doctorName.toUpperCase(), 141, FONT.head, 76),
      ...centred(data.doctorSpecialty.toUpperCase(), 202, FONT.head, 60.5),
      ...centred(data.clinicName, 255, FONT.sans, 40.6),
      ...centred(data.clinicAddress, 257 + shift, FONT.sans, 40.6),
      ...centred([data.doctorEmail, data.doctorPhone].filter(Boolean).join(' | '), 299 + shift, FONT.bold, 31.4),
      label('Name:', 155, 391),
      label('Age/Sex:', 1045, 391),
      label('Address:', 155, 476),
      label('Date:', 1057, 476),
      ...value(data.patientName, 669.5, 700, 372),
      ...value([data.patientAge, sex].filter(Boolean).join(' / '), 1291, 212, 372),
      ...value(data.patientAddress, 669.5, 700, 465),
      ...value(printedDate(data.date), 1294, 216, 465),
    ];
  }

  /** What is filled in above a rule. Long names and addresses take two lines, so they stay readable. */
  function value(text: string, x: number, width: number, baseline: number): TextMark[] {
    if (!text) return [];
    const mark = { part: 'patient', x, align: 'middle', font: FONT.body } as const;
    const oneLine = fitSize(text, FONT.body, 40, width);
    const halves = oneLine < 30 ? splitInTwo(text, FONT.body) : null;
    if (!halves) return [{ ...mark, text, baseline: baseline + shift, size: oneLine }];
    const size = Math.min(...halves.map((half) => fitSize(half, FONT.body, 30, width)));
    return halves.map((half, i) => ({ ...mark, text: half, baseline: baseline + shift - 22 + i * 29, size }));
  }

  function footerTexts(): TextMark[] {
    const small = (part: 'licence' | 'signer', text: string, x: number, baseline: number, width: number): TextMark => ({
      part, text, x, baseline, align: 'middle', font: FONT.sans, size: fitSize(text, FONT.sans, 30.9, width),
    });
    return [
      ...foot.licences.map((text, i) => small('licence', text, 1143, foot.baselines[i]!, 490)),
      ...(data.doctorName ? [small('signer', data.doctorName.toUpperCase(), 1134.5, foot.nameBaseline, 510)] : []),
      { part: 'label', text: 'Signature', x: 1143, baseline: 1921, align: 'middle', font: FONT.body, size: 28 },
    ];
  }

  function medicineBlock(item: PrescriptionItem): Block {
    const name = item.generic && item.brand ? `${item.generic} (${item.brand})` : item.generic || item.brand;
    const dose = [item.strength, item.form].filter(Boolean).join(' ');
    const quantity = item.quantity && (item.quantity.startsWith('#') ? item.quantity : `#${item.quantity}`);
    const quantityWidth = quantity ? measure(quantity, FONT.body, BODY.size) + 24 : 0;
    const ownLine = quantityWidth > WIDTH / 2;
    const room = WIDTH - (ownLine ? 0 : quantityWidth);
    const full = [name, dose].filter(Boolean).join(' ');
    const text = (value: string): Line => ({ text: value });

    const lines: Line[] =
      measure(full, FONT.body, BODY.size) <= room
        ? [text(full)]
        : [...wrap(name, WIDTH, room).map(text), ...(dose ? wrap(dose, WIDTH).map(text) : [])];
    if (quantity && ownLine) lines.push(...wrap(quantity, WIDTH).map((part) => ({ quantity: part })));
    else if (quantity) lines[0]!.quantity = quantity;
    if (item.sig) lines.push(...wrap(`Sig. ${item.sig}`, WIDTH).map(text));
    return { title: name, lines };
  }

  /** Splits a medicine over two sheets only if it cannot fit a sheet of its own. */
  function paginate(all: Block[], capacity: number): (Line & { row: number })[][] {
    const pages: (Line & { row: number })[][] = [[]];
    let used = 0;
    const newPage = () => {
      pages.push([]);
      used = 0;
    };
    const put = (line: Line) => pages[pages.length - 1]!.push({ ...line, row: used++ });

    for (const { title, lines } of all) {
      const gap = used ? 1 : 0;
      if (used + gap + lines.length <= capacity) {
        used += gap;
        lines.forEach(put);
        continue;
      }
      if (used) newPage();
      const heading = title ? wrap(`${title} (continued)`, WIDTH).slice(0, 2) : [];
      for (const line of lines) {
        if (used >= capacity) {
          newPage();
          heading.forEach((text) => put({ text }));
        }
        put(line);
      }
    }
    return pages;
  }
}

function textTools(measure: Measure) {
  /** The largest size, up to `size`, at which `text` fits on one line. */
  const fitSize = (text: string, font: Font, size: number, room: number) => {
    const width = measure(text, font, size);
    return width > room ? (size * room * 0.99) / width : size;
  };

  /** Splits at the space that gives the most even halves. */
  const splitInTwo = (text: string, font: Font): [string, string] | null => {
    const words = text.split(/\s+/);
    let best: { halves: [string, string]; widest: number } | null = null;
    for (let i = 1; i < words.length; i++) {
      const halves: [string, string] = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
      const widest = Math.max(...halves.map((half) => measure(half, font, 30)));
      if (!best || widest < best.widest) best = { halves, widest };
    }
    return best && best.halves;
  };

  /** Keeps every character; a word too long for a line continues on the next. */
  const wrap = (text: string, width: number, firstWidth = width, size = BODY.size): string[] => {
    const lines: string[] = [];
    let line = '';
    const fits = (value: string) => measure(value, FONT.body, size) <= (lines.length ? width : firstWidth);
    const push = () => {
      lines.push(line.trimEnd());
      line = '';
    };
    text.split(/\r?\n/).forEach((paragraph, index) => {
      if (index > 0) push();
      for (let token of paragraph.split(/(\s+)/).filter(Boolean)) {
        if (fits(line + token)) {
          line += token;
          continue;
        }
        if (/^\s+$/.test(token)) continue;
        if (line.trim()) push();
        while (!fits(token) && token.length > 1) {
          const characters = Array.from(token);
          let count = characters.length - 1;
          while (count > 1 && !fits(characters.slice(0, count).join(''))) count--;
          line = characters.slice(0, count).join('');
          push();
          token = characters.slice(count).join('');
        }
        line += token;
      }
    });
    push();
    return lines;
  };

  return { fitSize, splitInTwo, wrap };
}

/** The licence lines stand on the signature rule, and the name above as many as there are. */
function signatureBlock(rx: Sheet) {
  const licences = [
    rx.doctorLicence && `LIC NO:  ${rx.doctorLicence}`,
    rx.doctorPtr && `PTR: ${rx.doctorPtr}`,
    rx.doctorS2 && `S2: ${rx.doctorS2}`,
  ].filter(Boolean);
  const baselines = [1776, 1817, 1858].slice(3 - licences.length);
  const nameBaseline = licences.length ? baselines[0]! - 35 : 1858;
  return { licences, baselines, nameBaseline, bottom: nameBaseline + SIGNATURE.overlap };
}

function signatureBox(ink: { width: number; height: number }, bottom: number): Box {
  const scale = Math.min(SIGNATURE.maxWidth / ink.width, SIGNATURE.maxHeight / ink.height);
  const width = Math.max(1, Math.round(ink.width * scale));
  const height = Math.max(1, Math.round(ink.height * scale));
  return { x: Math.round(SIGNATURE.centre - width / 2), y: bottom - height, width, height };
}

function printedDate(date: string): string {
  const [year, month, day] = (/^\d{4}-\d{2}-\d{2}/.exec(date)?.[0] ?? today()).split('-');
  return `${month}/${day}/${year}`;
}

/** Spaces around what was typed are not printed. */
function trimmed(rx: Sheet): Sheet {
  const trim = <T extends object>(value: T): T =>
    Object.fromEntries(Object.entries(value).map(([name, field]) => [name, typeof field === 'string' ? field.trim() : field])) as T;
  return { ...trim(rx), items: rx.items.map(trim), tests: rx.tests.map(trim) };
}
