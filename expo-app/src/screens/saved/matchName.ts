/** Small letters without accents, so that "patino" finds "Patiño". */
export const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Whether every typed word begins a word of the name, in any order. `name` is already `plain`. */
export function matchName(name: string, query: string): boolean {
  const words = name.split(/[^\p{L}\p{N}]+/u);
  return plain(query)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .every((typed) => words.some((word) => word.startsWith(typed)));
}
