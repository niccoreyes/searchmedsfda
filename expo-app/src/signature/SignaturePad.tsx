import { useMemo, useRef, useState } from 'react';
import { PanResponder, View, type GestureResponderEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { InkPoint } from '../prescription';
import { PAD, toPoint } from './ink';
import type { SignaturePadProps } from './SignaturePad.types';
import { INK, usePadStyles } from './style';
import { strokePath } from './svg';

export function SignaturePad({ strokes, onStroke }: SignaturePadProps) {
  const styles = usePadStyles();
  const [drawing, setDrawing] = useState<InkPoint[]>([]);
  const points = useRef<InkPoint[]>([]);
  const start = useRef(0);
  const size = useRef({ width: 1, height: 1 });
  const done = useRef(onStroke);
  done.current = onStroke;

  const responder = useMemo(() => {
    const draw = (next: InkPoint[]) => setDrawing((points.current = next));
    const add = ({ nativeEvent: e }: GestureResponderEvent) =>
      draw([...points.current, toPoint({ x: e.locationX, y: e.locationY, ...size.current }, e.timestamp - start.current)]);
    const finish = () => {
      if (points.current.length) done.current(points.current);
      draw([]);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // Keeps anything around the pad from scrolling away mid-signature.
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (event) => {
        start.current = event.nativeEvent.timestamp;
        add(event);
      },
      onPanResponderMove: add,
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
    });
  }, []);

  return (
    <View
      {...responder.panHandlers}
      accessible
      role="img"
      aria-label={strokes.length ? 'Signature pad, signed' : 'Signature pad, empty'}
      onLayout={({ nativeEvent: { layout } }) => (size.current = { width: layout.width, height: layout.height })}
      style={styles.pad}
    >
      <Svg pointerEvents="none" width="100%" height="100%" viewBox={`0 0 ${PAD.width} ${PAD.height}`}>
        <Path {...INK} d={[...strokes, ...(drawing.length ? [drawing] : [])].map(strokePath).join('') || 'M0 0'} />
      </Svg>
    </View>
  );
}
