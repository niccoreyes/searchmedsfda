import { radius, themed } from '../ui/tokens';

/** Always white with black ink, because that is how it prints. */
export const usePadStyles = themed((c) => ({
  pad: {
    flex: 1,
    minHeight: 140,
    borderWidth: 1,
    borderColor: c.edge,
    borderRadius: radius.control,
    backgroundColor: PAPER,
    overflow: 'hidden',
    // Dragging must draw, not select the text around the pad.
    userSelect: 'none',
  },
  guide: {
    position: 'absolute',
    left: '8%',
    right: '8%',
    bottom: '24%',
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderColor: '#94a3b8',
    color: '#475569',
    textAlign: 'center',
  },
}));
const PAPER = '#ffffff';
export const INK = '#000000';
