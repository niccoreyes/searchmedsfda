import { isMember } from '../src/voice/members';

/** Names are only checked with SNOMED CT where both the region and the time zone of the phone are of a Member. */
test.each([
  ['PH', 'Asia/Manila'], ['US', 'Asia/Manila'], ['GB', 'Europe/London'], ['IN', 'Asia/Calcutta'], ['IN', 'Asia/Kolkata'], ['HK', 'Asia/Hong_Kong'],
  ['AR', 'America/Argentina/Buenos_Aires'], ['AR', 'America/Buenos_Aires'], ['ph', 'Asia/Manila'],
])('%s in %s is a Member', (region, zone) => expect(isMember(region, zone)).toBe(true));

test.each([
  ['VN', 'Asia/Ho_Chi_Minh'], ['US', 'Asia/Ho_Chi_Minh'], ['VN', 'Asia/Manila'], ['JP', 'Asia/Tokyo'], ['CN', 'Asia/Shanghai'], ['TW', 'Asia/Taipei'], ['PR', 'America/Puerto_Rico'],
])('%s in %s is not', (region, zone) => expect(isMember(region, zone)).toBe(false));

test.each([
  ['', 'Asia/Manila'], [undefined, undefined], ['PH', ''], ['PH', 'GMT'], ['PH', 'Etc/UTC'], ['PH', 'GMT+8'], ['PH', 'Asia/'], ['001', 'Asia/Manila'], ['PH', 'constructor/x'],
])('%s in %s is unknown, so not', (region, zone) => expect(isMember(region, zone)).toBe(false));
