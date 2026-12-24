import { StyleSheet } from 'react-native';

import { SIGNATURE_HEIGHT, SIGNATURE_WIDTH } from '../prescription';
import { colors } from '../ui/theme';

export const padStyle = StyleSheet.create({
  pad: {
    width: '100%',
    maxWidth: SIGNATURE_WIDTH,
    aspectRatio: SIGNATURE_WIDTH / SIGNATURE_HEIGHT,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.edge,
    borderRadius: 8,
    backgroundColor: colors.card,
    overflow: 'hidden',
    // Dragging must draw, not select the text around the pad.
    userSelect: 'none',
  },
});
