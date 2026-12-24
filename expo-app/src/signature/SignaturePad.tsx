import { useMemo, useRef, useState } from 'react';
import { PanResponder, View, type GestureResponderEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { InkPoint } from '../prescription';
import { Text } from '../ui/Text';
import { addPoint, outline } from './ink';
import type { SignaturePadProps } from './SignaturePad.types';
import { INK, usePadStyles } from './style';

export function SignaturePad({ strokes, ...props }: SignaturePadProps) {
  const styles = usePadStyles();
  const [drawing, setDrawing] = useState<InkPoint[]>([]);
  const points = useRef<InkPoint[]>([]);
  const start = useRef(0);
  const size = useRef({ width: 1, height: 1 });
  const call = useRef(props);
  call.current = props;

  const responder = useMemo(() => {
    const draw = (next: InkPoint[]) => {
      if (next !== points.current) setDrawing((points.current = next));
    };
    const add = ({ nativeEvent: e }: GestureResponderEvent) =>
      draw(addPoint(points.current, e.locationX, e.locationY, e.timestamp - start.current, size.current));
    const finish = () => {
      if (points.current.length) call.current.onStroke(points.current);
      draw([]);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // Nothing around the pad may take the touch mid-signature.
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (event) => {
        start.current = event.nativeEvent.timestamp;
        call.current.onStart();
        add(event);
      },
      onPanResponderMove: add,
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
    });
  }, []);

  const saved = useMemo(() => outline(strokes).path, [strokes]);
  const empty = !strokes.length && !drawing.length;
  return (
    <View
      {...responder.panHandlers}
      accessible
      role="img"
      aria-label={strokes.length ? 'Signature area, signed' : 'Signature area, empty'}
      onLayout={({ nativeEvent: { layout } }) => {
        size.current = { width: layout.width, height: layout.height };
        props.onSize(size.current);
      }}
      style={styles.pad}
    >
      {empty && (
        <Text variant="small" style={styles.guide}>
          Sign here
        </Text>
      )}
      <Svg pointerEvents="none" width="100%" height="100%" style={{ position: 'absolute' }}>
        <Path fill={INK} d={saved || 'M0 0'} />
        <Path fill={INK} d={outline([drawing]).path || 'M0 0'} />
      </Svg>
    </View>
  );
}
