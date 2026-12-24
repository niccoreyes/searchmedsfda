import { useMemo, useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { form, useForm } from '../form';
import { SIGNATURE_HEIGHT, SIGNATURE_WIDTH } from '../prescription';
import { extendStroke, startStroke, toPoint } from './ink';
import { padStyle } from './style';

export function SignaturePad() {
  const saved = useForm((rx) => rx.signature);
  const [stroke, setStroke] = useState('');
  const strokeRef = useRef('');
  const size = useRef({ width: 1, height: 1 });

  const responder = useMemo(() => {
    const draw = (next: string) => setStroke((strokeRef.current = next));
    const finish = () => {
      if (strokeRef.current) form.update({ signature: form.get().signature + strokeRef.current });
      draw('');
    };
    const point = (x: number, y: number) => toPoint(x, y, size.current.width, size.current.height);
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // Keeps the surrounding form from scrolling away mid-signature.
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: ({ nativeEvent: e }) => draw(startStroke(point(e.locationX, e.locationY))),
      onPanResponderMove: ({ nativeEvent: e }) =>
        draw(strokeRef.current + extendStroke(point(e.locationX, e.locationY))),
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
    });
  }, []);

  return (
    <View
      {...responder.panHandlers}
      accessible
      accessibilityRole="image"
      accessibilityLabel={saved ? 'Signature pad, signed' : 'Signature pad, empty'}
      onLayout={(e) => (size.current = e.nativeEvent.layout)}
      style={padStyle.pad}
    >
      <Svg pointerEvents="none" width="100%" height="100%" viewBox={`0 0 ${SIGNATURE_WIDTH} ${SIGNATURE_HEIGHT}`}>
        <Path d={saved + stroke || 'M0 0'} fill="none" stroke="#111" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </View>
  );
}
