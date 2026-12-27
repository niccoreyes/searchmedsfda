/**
 * The Members of SNOMED International, as listed on https://www.snomed.org/members on 27 December 2026: 55. The list has Hong
 * Kong, and not mainland China. A territory of a Member that has a code of its own is left out, since the page does not name it.
 */
const COUNTRIES = 'AD AE AR AT AU BE BN BZ CA CH CL CR CY CZ DE DK EE ES FI FR GB HK HR HU ID IE IL IN IS JM JO KR LT LU LV MN MT MY NL NO NZ PH PT QA SA SE SG SI SK SV TH US UY UZ ZA'.split(' ');

/** Their time zones, with older names that phones still use: zone.tab and backward of https://data.iana.org/time-zones/tzdb/. */
const ZONES: Record<string, string> = {
  Africa:
    'Ceuta Johannesburg',
  America:
    'Adak Anchorage Argentina/Buenos_Aires Argentina/Catamarca Argentina/ComodRivadavia Argentina/Cordoba Argentina/Jujuy ' +
    'Argentina/La_Rioja Argentina/Mendoza Argentina/Rio_Gallegos Argentina/Salta Argentina/San_Juan Argentina/San_Luis ' +
    'Argentina/Tucuman Argentina/Ushuaia Atikokan Atka Belize Blanc-Sablon Boise Buenos_Aires Cambridge_Bay Catamarca Chicago ' +
    'Cordoba Costa_Rica Coyhaique Creston Dawson Dawson_Creek Denver Detroit Edmonton El_Salvador Fort_Nelson Fort_Wayne Glace_Bay ' +
    'Goose_Bay Halifax Indiana/Indianapolis Indiana/Knox Indiana/Marengo Indiana/Petersburg Indiana/Tell_City Indiana/Vevay ' +
    'Indiana/Vincennes Indiana/Winamac Indianapolis Inuvik Iqaluit Jamaica Jujuy Juneau Kentucky/Louisville Kentucky/Monticello ' +
    'Knox_IN Los_Angeles Louisville Mendoza Menominee Metlakatla Moncton Montevideo Montreal New_York Nipigon Nome ' +
    'North_Dakota/Beulah North_Dakota/Center North_Dakota/New_Salem Pangnirtung Phoenix Punta_Arenas Rainy_River Rankin_Inlet ' +
    'Regina Resolute Rosario Santiago Shiprock Sitka St_Johns Swift_Current Thunder_Bay Toronto Vancouver Whitehorse Winnipeg ' +
    'Yakutat Yellowknife',
  Antarctica:
    'Macquarie',
  Asia:
    'Amman Bangkok Brunei Calcutta Choibalsan Dubai Famagusta Hong_Kong Hovd Jakarta Jayapura Jerusalem Kolkata Kuala_Lumpur ' +
    'Kuching Makassar Manila Nicosia Pontianak Qatar Riyadh Samarkand Seoul Singapore Tashkent Tel_Aviv Ujung_Pandang Ulaanbaatar ' +
    'Ulan_Bator',
  Atlantic:
    'Azores Canary Madeira Reykjavik',
  Australia:
    'ACT Adelaide Brisbane Broken_Hill Canberra Currie Darwin Eucla Hobart LHI Lindeman Lord_Howe Melbourne NSW North Perth ' +
    'Queensland South Sydney Tasmania Victoria West Yancowinna',
  Canada:
    'Atlantic Central Eastern Mountain Newfoundland Pacific Saskatchewan Yukon',
  Chile:
    'Continental EasterIsland',
  Europe:
    'Amsterdam Andorra Belfast Berlin Bratislava Brussels Budapest Busingen Copenhagen Dublin Helsinki Lisbon Ljubljana London ' +
    'Luxembourg Madrid Malta Nicosia Oslo Paris Prague Riga Stockholm Tallinn Vienna Vilnius Zagreb Zurich',
  Pacific:
    'Auckland Chatham Easter Honolulu',
  US:
    'Alaska Aleutian Arizona Central East-Indiana Eastern Hawaii Indiana-Starke Michigan Mountain Pacific',
};

/**
 * Whether both the region set on a phone and its time zone belong to a Member. Many phones keep the region they were sold
 * with, and most set the time zone by themselves, so one alone is not enough. Unknown is no.
 */
export function isMember(region: string | undefined, zone: string | undefined): boolean {
  const [area = '', place = ''] = (zone ?? '').split(/\/(.*)/);
  return COUNTRIES.includes((region ?? '').toUpperCase()) && !!place && Object.hasOwn(ZONES, area) && ZONES[area]!.split(' ').includes(place);
}
