import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { Animated, PanResponder } from 'react-native';

import { motion } from '../ui/tokens';

const EDGE = 24;
const FAR_ENOUGH = 90;

/** Swiping from the left edge returns to the previous screen, as everywhere on iPhone. */
export function SwipeBack({ onBack, shown, children }: { onBack: () => void; shown: boolean; children: ReactNode }) {
  const x = useRef(new Animated.Value(0)).current;
  // A screen swiped away and opened again before it was gone would otherwise stay where the finger left it.
  useLayoutEffect(() => void (shown && x.setValue(0)), [shown, x]);
  const back = useRef(onBack);
  back.current = onBack;
  const responder = useMemo(() => {
    const settle = () => Animated.timing(x, { toValue: 0, duration: motion.fast, useNativeDriver: true }).start();
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { x0, dx, dy }) => x0 < EDGE && dx > 8 && dx > Math.abs(dy) * 2,
      onPanResponderMove: (_, { dx }) => x.setValue(Math.max(dx, 0)),
      onPanResponderRelease: (_, { dx, vx }) => (dx > FAR_ENOUGH || vx > 0.6 ? back.current() : settle()),
      onPanResponderTerminate: settle,
    });
  }, [x]);
  return (
    <Animated.View {...responder.panHandlers} style={{ flex: 1, transform: [{ translateX: x }] }}>
      {children}
    </Animated.View>
  );
}
