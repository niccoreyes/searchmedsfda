import Svg, { Path } from 'react-native-svg';

import { icons, type IconProps } from './icons';

/** Decoration: the control around it carries the name. */
export const Icon = ({ name, color, size = 20 }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" pointerEvents="none">
    <Path d={icons[name]} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);
