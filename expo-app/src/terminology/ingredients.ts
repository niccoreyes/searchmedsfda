/** Reads the ingredients out of a generic name as the FDA writes it. Shared by the script that asks for their codes and by the service. */

export const wordsOf = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f®™©]/g, '').replace(/\s+/g, ' ').trim();

/** Cuts at a separator that is not inside brackets. */
function cut(text: string, separator: RegExp): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const letter = text[i]!;
    if ('(['.includes(letter)) depth++;
    else if (')]'.includes(letter)) depth = Math.max(0, depth - 1);
    else if (!depth) {
      separator.lastIndex = i;
      const found = separator.exec(text);
      if (found) {
        parts.push(text.slice(from, i));
        from = i + found[0].length;
        i = from - 1;
      }
    }
  }
  return [...parts, text.slice(from)].map((part) => part.replace(/^[\s.,;:*-]+|[\s.,;:*-]+$/g, '')).filter(Boolean);
}

/** The parts of a combination, in the order they are written. */
export const partsOf = (generic: string): string[] => cut(wordsOf(generic), / ?[+;&] ?| and |, | ?\/ ?/y).filter((part, i) => !i || !ASIDE.test(part));
/** Said after a comma of the ingredient before it. */
const ASIDE = /^(?:recombinant(?: dna)?|refined|(?:highly )?purified|preservative[- ]free|live|attenuated|live,? attenuated|inactivated|adsorbed|anhydrous|equine|bovine|porcine|human|sterile|usp|bp)$/;

/** What brackets may say without making it something else: the salt, how it was made, that it is for animals. The plant in "Insulin (Costus igneus)" is another thing. */
const ADDS = /^\s*(?:(?:as|eq\.?|equivalent to)\b(?!.*[+;&/])(?!.* (?:and|with) ).*|r-?dna(?: origin)?|recombinant(?: dna)?|recombinant dna origin|vet(?:erinary)?\.?|human|usp|bp|ph\. ?eur\.?)\s*$/;

/** The ways one ingredient may be looked up. "Iron (as Ferrous Sulfate)" is iron, whose amount the strength gives. */
export function lookupsOf(part: string): string[] {
  const brackets = [...part.matchAll(/\(([^()]*)\)|\[([^[\]]*)\]/g)].map((found) => found[1] ?? found[2] ?? '');
  if (!brackets.length || !brackets.every((inside) => ADDS.test(inside))) return [part];
  const plain = part.replace(/\([^()]*\)|\[[^[\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!plain || /[()[\]]/.test(plain)) return [part];
  return brackets.every((inside) => /^\s*(?:as|eq|vet)/.test(inside)) ? [plain, part] : [part, plain];
}

/** Words of the sale and not of an ingredient. */
export const SALE = /supplement|registered|therapeutic|flavou?r|formulation|reverse|\bfor\b|\bwith\b|drink|capsule|tablet|softgel|powder|beverage|coffee|\btea\b(?! tree oil\b)|\bjuice\b|\bmilk\b|syrup|sachet|\d ?(?:mg|mcg|ml|g)\b|[®™©]/;
/** Everything about a generic name that may have a code: the whole name, then each part. */
export const namesOf = (generic: string): string[] => {
  const whole = wordsOf(generic);
  const parts = partsOf(generic);
  // The Library writes combinations in its own way. A short one may be known as it is, as co-amoxiclav.
  return [...new Set([...(parts.length < 3 ? lookupsOf(whole) : []), ...parts.flatMap(lookupsOf)])].filter((name) => name.length < 90 && /[a-z]{2}/.test(name) && !SALE.test(name));
};
