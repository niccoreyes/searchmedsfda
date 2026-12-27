import { device } from '../store/device';
import { isMember } from './members';

/** SNOMED CT is licensed by country, so names are only checked with it where the phone says it is in a Member. Nothing asks for the location. */
export function snomedHere(): boolean {
  try {
    const { region, zone } = device.country();
    return isMember(region, zone);
  } catch {
    return false;
  }
}
