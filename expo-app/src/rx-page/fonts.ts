/**
 * The fonts of the printed page, always the bundled ones so that it looks the same everywhere.
 * Roboto Condensed, Arimo and Open Sans, SIL Open Font License 1.1: see `assets/fonts`.
 */
const LATIN =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,' +
  'U+2212,U+2215,U+FEFF,U+FFFD';
const LATIN_EXT =
  'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,' +
  'U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';
const GREEK =
  'U+0370-0377,U+037A-037F,U+0384-038A,U+038C,U+038E-03A1,U+03A3-03FF';
const MATH =
  'U+0302-0303,U+0305,U+0307-0308,U+0310,U+0312,U+0315,U+031A,U+0326-0327,U+032C,U+032F-0330,U+0332-0333,U+0338,U+033A,U+0346,' +
  'U+034D,U+0391-03A1,U+03A3-03A9,U+03B1-03C9,U+03D1,U+03D5-03D6,U+03F0-03F1,U+03F4-03F5,U+2016-2017,U+2034-2038,U+203C,U+2040,' +
  'U+2043,U+2047,U+2050,U+2057,U+205F,U+2070-2071,U+2074-208E,U+2090-209C,U+20D0-20DC,U+20E1,U+20E5-20EF,U+2100-2112,U+2114-2115,' +
  'U+2117-2121,U+2123-214F,U+2190,U+2192,U+2194-21AE,U+21B0-21E5,U+21F1-21F2,U+21F4-2211,U+2213-2214,U+2216-22FF,U+2308-230B,' +
  'U+2310,U+2319,U+231C-2321,U+2336-237A,U+237C,U+2395,U+239B-23B7,U+23D0,U+23DC-23E1,U+2474-2475,U+25AF,U+25B3,U+25B7,U+25BD,' +
  'U+25C1,U+25CA,U+25CC,U+25FB,U+266D-266F,U+27C0-27FF,U+2900-2AFF,U+2B0E-2B11,U+2B30-2B4C,U+2BFE,U+3030,U+FF5B,U+FF5D,' +
  'U+1D400-1D7FF,U+1EE00-1EEFF';

export interface FontFile {
  family: string;
  weight: string;
  /** The characters this file is used for. */
  range: string;
  /** What `require` gives for the file. */
  file: unknown;
}

export const FONT_FILES: FontFile[] = [
  { family: 'RxHead', weight: '900', range: LATIN, file: require('../../assets/fonts/roboto-condensed-latin-900-normal.woff2') },
  { family: 'RxHead', weight: '900', range: LATIN_EXT, file: require('../../assets/fonts/roboto-condensed-latin-ext-900-normal.woff2') },
  { family: 'RxSans', weight: '400', range: LATIN, file: require('../../assets/fonts/arimo-latin-400-normal.woff2') },
  { family: 'RxSans', weight: '400', range: LATIN_EXT, file: require('../../assets/fonts/arimo-latin-ext-400-normal.woff2') },
  { family: 'RxSans', weight: '700', range: LATIN, file: require('../../assets/fonts/arimo-latin-700-normal.woff2') },
  { family: 'RxSans', weight: '700', range: LATIN_EXT, file: require('../../assets/fonts/arimo-latin-ext-700-normal.woff2') },
  { family: 'RxBody', weight: '400', range: LATIN, file: require('../../assets/fonts/open-sans-latin-400-normal.woff2') },
  { family: 'RxBody', weight: '400', range: LATIN_EXT, file: require('../../assets/fonts/open-sans-latin-ext-400-normal.woff2') },
  { family: 'RxBody', weight: '400', range: GREEK, file: require('../../assets/fonts/open-sans-greek-400-normal.woff2') },
  { family: 'RxBody', weight: '400', range: MATH, file: require('../../assets/fonts/open-sans-math-400-normal.woff2') },
];
