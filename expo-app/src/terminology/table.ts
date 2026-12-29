/** The cleaned list as columns, each with its distinct values once, so that the service starts quickly and stays small. */
export interface Column {
  values: unknown[];
  /** For every row the place of its value, from 1. 0 is none. */
  at: number[];
}
export interface Generic {
  code: string;
  display: string;
  /** Other names and shorthand, to find it by. */
  also?: string[];
  parent?: string;
  /** As in the column of the products: an RXCUI, or `own:` and the code of a generic. */
  ingredients?: string[];
  rxnorm?: string;
  /** Whether RxNorm has the same thing, and not one without the salt. */
  exact?: boolean;
  inactive?: boolean;
}
export interface Table {
  /** Of the data: the list of the FDA and the way of cleaning it. */
  version: string;
  /** The day the list was read, on which an expired registration is judged. */
  date: string;
  rxnorm: string;
  cvx: string;
  count: number;
  columns: Record<string, Column>;
  /** Ingredients and combinations of RxNorm that the list uses. */
  generics: Generic[];
  concepts: Record<string, string>;
}

export function pack<T extends object>(rows: T[]): Record<string, Column> {
  const columns: Record<string, Column> = {};
  const seen: Record<string, Map<string, number>> = {};
  rows.forEach((row, i) => {
    for (const [name, value] of Object.entries(row)) {
      if (value === undefined) continue;
      const column = (columns[name] ??= { values: [], at: new Array<number>(rows.length).fill(0) });
      const places = (seen[name] ??= new Map());
      const key = JSON.stringify(value);
      let at = places.get(key);
      if (!at) places.set(key, (at = column.values.push(value)));
      column.at[i] = at;
    }
  });
  return columns;
}

export const cell = <T,>(table: Table, name: string, row: number): T | undefined => {
  const column = table.columns[name];
  return column?.values[column.at[row]! - 1] as T | undefined;
};
