import type { PrescriptionItem } from '../../prescription';

/** One medicine per block, laid out exactly as the earlier web app copies it. */
export function rxBlocks(items: PrescriptionItem[]): { line: string; sig: string }[] {
  return items.map((item, index) => {
    const [generic, brand, strength, form, quantity, sig] = [item.generic, item.brand, item.strength, item.form, item.quantity, item.sig].map((value) => value.trim());
    const name = brand ? `${generic} (${brand})` : generic;
    return {
      line: `${index + 1}. ${name} ${strength} ${form}${quantity ? ` #${quantity}` : ''}`.trim(),
      sig: sig ? `Sig. ${sig}` : '',
    };
  });
}

export const rxText = (items: PrescriptionItem[]) =>
  rxBlocks(items)
    .map(({ line, sig }) => [line, sig].filter(Boolean).join('\n'))
    .join('\n\n');
