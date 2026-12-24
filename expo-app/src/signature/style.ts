import { radius, themed } from '../ui/tokens';
import { PAD } from './ink';

/** Always white with black ink, because that is how it prints. */
export const usePadStyles = themed((c) => ({
  pad: {
    width: '100%',
    aspectRatio: PAD.width / PAD.height,
    borderWidth: 1,
    borderColor: c.edge,
    borderRadius: radius.control,
    backgroundColor: '#ffffff',
    overflow: 'hidden',
    // Dragging must draw, not select the text around the pad.
    userSelect: 'none',
  },
}));
export const INK = { fill: 'none', stroke: '#111', strokeWidth: 4, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
