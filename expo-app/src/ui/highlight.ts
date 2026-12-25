export interface Part {
  text: string;
  match: boolean;
}

/** Splits `text` where any word of `query` occurs. Overlapping matches become one. */
export function highlightParts(text: string, query: string): Part[] {
  const lower = text.toLowerCase();
  // Some letters change length in lower case, which would shift every later position.
  if (lower.length !== text.length) return [{ text, match: false }];
  const hit = new Uint8Array(text.length);
  for (const word of new Set(query.toLowerCase().split(/\s+/).filter(Boolean))) {
    for (let at = lower.indexOf(word); at >= 0; at = lower.indexOf(word, at + 1)) {
      hit.fill(1, at, at + word.length);
    }
  }
  const parts: Part[] = [];
  for (let start = 0, end = 1; start < text.length; start = end++) {
    while (end < text.length && hit[end] === hit[start]) end++;
    parts.push({ text: text.slice(start, end), match: hit[start] === 1 });
  }
  return parts;
}
