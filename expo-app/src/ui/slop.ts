import { Platform } from 'react-native';

import { TOUCH } from './tokens';

/**
 * Lets something lower than a fingertip answer to touches just above and below it, without taking
 * up the room. In browsers `public/index.html` adds the area. Leave `space.s` between such rows.
 */
export function slop(height: number): object {
  const extra = Math.max(0, Math.ceil((TOUCH - height) / 2));
  if (!extra) return {};
  return Platform.OS === 'web' ? { dataSet: { slop: String(extra) } } : { hitSlop: { top: extra, bottom: extra } };
}
