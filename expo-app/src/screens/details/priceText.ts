import type { Offer, OwnPrice } from '../../market/prices';

export const pesos = (amount: number) => `₱${amount.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-12-25" as "25 Dec 2026". */
export function day(iso: string): string {
  const [year, month, date] = iso.split('-').map(Number);
  return `${date} ${MONTHS[month! - 1]} ${year}`;
}

const many = (unit: string) => (unit === 'vial or ampoule' ? 'vials or ampoules' : unit.replace(/y$/, 'ie').replace(/ch$/, 'che') + 's');

/** The price as asked, with what it buys as far as that is known. */
export function packText({ price, pack, size }: Offer, unit: string): string {
  const asked = pesos(price);
  if (unit === 'mL' || unit === 'g') {
    if (!size) return `${asked}, size not stated`;
    if (!pack) return `${asked}, ${size} ${unit}, number not stated`;
    return `${asked} for ${pack > 1 ? `${pack} × ` : ''}${size} ${unit}`;
  }
  if (!pack) return `${asked}, pack not stated`;
  const one = unit || 'inhaler';
  // The price of one is already said.
  if (pack === 1 && unit) return `Sold as 1 ${one}`;
  return `${asked} for ${pack} ${pack > 1 ? many(one) : one}`;
}

/** A brand is kept in small letters to compare it. */
export const brandName = (brand: string) => brand.replace(/\btgp\b/, 'TGP').replace(/\britemed\b/, 'RiteMED').replace(/\bsouthstar drug\b/, 'South Star').replace(/(^| )[a-z]/g, (letter) => letter.toUpperCase());

export const unitText = (unit: string) => (unit ? `per ${unit}` : 'a pack');

/** "₱18.90", or "₱17.50–₱21.50". Given a unit, says what that is for: "₱18.90 per tablet". */
export function rangeText({ low, high }: { low: number; high: number }, unit?: string): string {
  const amount = pesos(low) === pesos(high) ? pesos(low) : `${pesos(low)}–${pesos(high)}`;
  return unit === undefined ? amount : `${amount} ${unitText(unit)}`;
}

/** What a product costs, and what that is for. */
export function ownText({ unit, low, high, anyMaker, house }: OwnPrice): { amount: string; per: string } {
  return { amount: rangeText({ low, high }), per: `${unitText(unit)}${house ? `, ${brandName(house)}` : anyMaker ? ', any maker' : ''}` };
}
