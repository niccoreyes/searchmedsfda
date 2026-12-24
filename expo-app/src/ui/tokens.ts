import { Platform, StyleSheet, useColorScheme, type TextStyle, type ViewStyle } from 'react-native';

/** Colours by the job they do. `tests/tokens.test.ts` checks the contrast of every pair in use. */
const light = {
  page: '#f8fafc',
  surface: '#ffffff',
  /** Fields, quiet buttons and filter chips. */
  sunken: '#f1f5f9',
  /** Card edges and dividers. Decoration only. */
  line: '#e2e8f0',
  /** Edges that show where a control is. */
  edge: '#718096',
  ink: '#1e293b',
  inkMuted: '#526077',
  primary: '#0f766e',
  primaryPressed: '#115e59',
  onPrimary: '#ffffff',
  /** Links, chosen items and icons. */
  accent: '#0f766e',
  accentSoft: '#ccfbf1',
  danger: '#b91c1c',
  dangerSoft: '#fef2f2',
  warning: '#92400e',
  warningSoft: '#fef3c7',
  success: '#166534',
  successSoft: '#dcfce7',
  info: '#1d4ed8',
  infoSoft: '#dbeafe',
  headerFrom: '#0f766e',
  headerTo: '#0b827a',
  onHeader: '#ffffff',
  headerButton: '#0a5f58',
  online: '#4ade80',
  onOnline: '#052e16',
  count: '#dc2626',
  onCount: '#ffffff',
  focus: '#0369a1',
  scrim: 'rgba(15, 23, 42, 0.5)',
};

export type Colors = typeof light;

const dark: Colors = {
  page: '#0f172a',
  surface: '#1e293b',
  sunken: '#2b3a51',
  line: '#334155',
  edge: '#8293ab',
  ink: '#f1f5f9',
  inkMuted: '#b3bfcf',
  primary: '#2dd4bf',
  primaryPressed: '#5eead4',
  onPrimary: '#042f2e',
  accent: '#5eead4',
  accentSoft: '#134e4a',
  danger: '#fca5a5',
  dangerSoft: '#450a0a',
  warning: '#fcd34d',
  warningSoft: '#451a03',
  success: '#86efac',
  successSoft: '#052e16',
  info: '#bfdbfe',
  infoSoft: '#1e3a8a',
  headerFrom: '#134e4a',
  headerTo: '#115e59',
  onHeader: '#ffffff',
  headerButton: '#0b3f3c',
  online: '#4ade80',
  onOnline: '#052e16',
  count: '#dc2626',
  onCount: '#ffffff',
  focus: '#7dd3fc',
  scrim: 'rgba(0, 0, 0, 0.6)',
};

export const palettes = { light, dark };
type Scheme = keyof typeof palettes;

const useScheme = (): Scheme => (useColorScheme() === 'dark' ? 'dark' : 'light');
export const useColors = (): Colors => palettes[useScheme()];

/** Styles for both appearances, made once each. Returns a hook that picks the right one. */
export function themed<const T extends Record<string, ViewStyle | TextStyle>>(make: (colors: Colors) => T): () => Readonly<T> {
  const made: Partial<Record<Scheme, Readonly<T>>> = {};
  return function useStyles() {
    const scheme = useScheme();
    return (made[scheme] ??= StyleSheet.create(make(palettes[scheme])));
  };
}

/** In browsers, text follows the reader's font size setting only when it is measured in rem. */
const size = (px: number) => (Platform.OS === 'web' ? (`${px / 16}rem` as unknown as number) : px);
const type = (px: number, line: number, fontWeight: TextStyle['fontWeight']) => ({
  fontSize: size(px),
  lineHeight: size(line),
  fontWeight,
});

export const typeScale = {
  /** Name of a screen or sheet. */
  heading: type(20, 26, '700'),
  /** Name of a section, and of a drug in a list. */
  title: type(17, 24, '600'),
  body: type(16, 24, '400'),
  strong: type(16, 24, '600'),
  label: type(14, 20, '600'),
  small: type(14, 20, '400'),
  /** The smallest text allowed. */
  caption: type(12, 16, '500'),
};
/** Fields use this, because iPhone browsers zoom the page for anything smaller than 16. */
export const inputText = { fontSize: size(16) };

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24 } as const;
export const radius = { small: 6, control: 10, card: 14, sheet: 20, full: 999 } as const;
export const elevation = {
  card: { boxShadow: '0 1px 2px rgba(0, 0, 0, 0.05)' },
  bar: { boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -2px rgba(0, 0, 0, 0.1)' },
  floating: { boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.2), 0 4px 6px -4px rgba(0, 0, 0, 0.2)' },
} as const;
export const motion = { fast: 150, base: 200 } as const;

/** Smallest touch target: 44 points on iPhone, 48 on Android and in browsers. */
export const TOUCH = Platform.OS === 'ios' ? 44 : 48;
/** Smallest height of a field with its label inside. */
export const FIELD = 54;
/** Window widths where the layout changes. */
export const breakpoint = { medium: 600, expanded: 840 } as const;

/** The scrolling content of a screen: readable line lengths on wide windows, with room at the end. */
export const screenContent = {
  width: '100%',
  maxWidth: 960,
  alignSelf: 'center',
  padding: space.l,
  paddingBottom: space.xl * 2,
  gap: space.l,
} as const satisfies ViewStyle;
