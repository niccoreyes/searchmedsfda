import type { Drug } from '../../drugs/pack';

/** The heading of a drug, and its brand when that says something more. */
export function names(drug: Drug) {
  const brand = drug.brand.toLowerCase() === 'none' ? '' : drug.brand;
  const name = drug.generic || brand || 'No name in the list';
  return { name, brand: brand === name ? '' : brand };
}

/** What kind of medicine it is, such as "Proton Pump Inhibitor". Nothing when the list has only a mark for "none". */
export const drugClass = ({ category }: Pick<Drug, 'category'>) => {
  const text = category.replace(/\s+/g, ' ').replace(/\.$/, '').trim();
  return /^(?:[-–—]*|n\/?a|none|not applicable)$/i.test(text) ? '' : text;
};

export const drugTitle = (drug: Drug) => {
  const { name, brand } = names(drug);
  return [name, brand, drug.strength].filter(Boolean).join(' ');
};

export const addLabel = (drug: Drug, added = false) => `${added ? 'Added, take off Rx' : 'Add to Rx'}: ${drugTitle(drug)}`;

export const detailsLabel = (drug: Drug) => `Details and prices: ${drugTitle(drug)}`;
