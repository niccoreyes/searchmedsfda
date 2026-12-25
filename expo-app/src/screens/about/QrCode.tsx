import Svg, { Path, Rect } from 'react-native-svg';

import { qrPath } from './qr';

/** Black on white in both appearances: many cameras cannot read a reversed code. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { size, path } = qrPath(text);
  return (
    <Svg accessible accessibilityRole="image" accessibilityLabel={label} width={200} height={200} viewBox={`0 0 ${size} ${size}`}>
      <Rect width={size} height={size} fill="#fff" />
      <Path d={path} fill="#000" />
    </Svg>
  );
}
