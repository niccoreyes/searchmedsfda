import type { Column, Drug } from './pack';

const HEADERS: Record<Column, string> = {
  reg: 'Registration Number',
  generic: 'Generic Name',
  brand: 'Brand Name',
  strength: 'Dosage Strength',
  form: 'Dosage Form',
  classification: 'Classification',
  category: 'Pharmacologic Category',
  manufacturer: 'Manufacturer',
  expiry: 'Expiry Date',
};

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let at = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  while (at < text.length) {
    let value = '';
    if (text[at] === '"') {
      for (at++; ; ) {
        const quote = text.indexOf('"', at);
        if (quote < 0) throw new Error('Unclosed quote in CSV');
        value += text.slice(at, quote);
        at = quote + 1;
        if (text[at] !== '"') break;
        value += '"';
        at++;
      }
    } else {
      const start = at;
      while (at < text.length && !',\r\n'.includes(text[at]!)) at++;
      value = text.slice(start, at);
    }
    row.push(value);
    if (text[at] === ',') {
      at++;
      if (at === text.length || text[at] === '\n' || text[at] === '\r') row.push('');
      else continue;
    }
    while (text[at] === '\r' || text[at] === '\n') at++;
    rows.push(row);
    row = [];
  }
  return rows;
}

/** Reads the FDA export. A note line above the header row is allowed. */
export function drugsFromCsv(text: string): Drug[] {
  const rows = parseCsv(text);
  const headerAt = rows.slice(0, 5).findIndex((row) => row.includes(HEADERS.reg));
  if (headerAt < 0) throw new Error('No header row with a Registration Number column');
  const columns = Object.entries(HEADERS).map(([key, title]) => {
    const index = rows[headerAt]!.indexOf(title);
    if (index < 0) throw new Error(`Missing column: ${title}`);
    return [key, index] as const;
  });
  return rows
    .slice(headerAt + 1)
    .map((row) => Object.fromEntries(columns.map(([key, i]) => [key, row[i] ?? ''])) as Record<Column, string>);
}
