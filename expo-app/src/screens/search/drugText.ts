import type { Drug } from '../../drugs/pack';

/** The heading of a drug, and its brand when that says something more. */
export function names(drug: Drug) {
  const brand = drug.brand.toLowerCase() === 'none' ? '' : drug.brand;
  const name = drug.generic || brand || 'No name in the list';
  return { name, brand: brand === name ? '' : brand };
}

export const addLabel = (drug: Drug) => {
  const { name, brand } = names(drug);
  return `Add to Rx: ${[name, brand, drug.strength].filter(Boolean).join(' ')}`;
};
