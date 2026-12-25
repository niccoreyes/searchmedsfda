import { icons, type IconProps } from './icons';

/** Decoration: the control around it carries the name. */
export const Icon = ({ name, color, size = 20 }: IconProps) => (
  <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" style={{ flexShrink: 0, pointerEvents: 'none' }}>
    <path d={icons[name]} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
