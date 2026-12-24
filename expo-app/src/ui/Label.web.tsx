import { unstable_createElement } from 'react-native';

import { text } from './theme';

export const Label = ({ children, htmlFor }: { children: string; htmlFor: string }) =>
  unstable_createElement('label', { htmlFor, style: [text.label, FONT], children });

const FONT = { fontFamily: 'system-ui, sans-serif' };
