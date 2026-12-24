import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { View } from 'react-native';

import type { InkPoint } from '../prescription';
import { Text } from '../ui/Text';
import { addPoint, outline } from './ink';
import type { SignaturePadProps } from './SignaturePad.types';
import { INK, usePadStyles } from './style';

export function SignaturePad({ strokes, onStart, onStroke, onSize }: SignaturePadProps) {
  const styles = usePadStyles();
  const pad = useRef<SVGSVGElement>(null);
  const live = useRef<SVGPathElement>(null);
  const drawing = useRef<{ pointer: number; start: number; points: InkPoint[] }>(undefined);
  const [touched, setTouched] = useState(false);
  const saved = useMemo(() => outline(strokes).path, [strokes]);

  const sized = useRef(onSize);
  sized.current = onSize;
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      if (width && height) sized.current({ width, height });
    });
    observer.observe(pad.current!);
    return () => observer.disconnect();
  }, []);

  /** Ink is written straight to the page while the pen moves; React hears about it at the end. */
  const add = (events: { clientX: number; clientY: number; timeStamp: number }[]) => {
    const now = drawing.current!;
    const box = pad.current!.getBoundingClientRect();
    for (const event of events) {
      now.points = addPoint(now.points, event.clientX - box.left, event.clientY - box.top, event.timeStamp - now.start, box);
    }
    live.current!.setAttribute('d', outline([now.points]).path);
  };
  // A touch the browser takes away still counts: what was drawn must not vanish.
  const finish = (event: PointerEvent) => {
    if (drawing.current?.pointer !== event.pointerId) return;
    onStroke(drawing.current.points);
    drawing.current = undefined;
    live.current!.setAttribute('d', '');
    setTouched(false);
  };

  return (
    <View style={styles.pad}>
      {!strokes.length && !touched && (
        <Text variant="small" aria-hidden style={styles.guide}>
          Sign here
        </Text>
      )}
      <svg
        ref={pad}
        role="img"
        aria-label={strokes.length ? 'Signature area, signed' : 'Signature area, empty'}
        fill={INK}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', touchAction: 'none', cursor: 'crosshair' }}
        onPointerDown={(event) => {
          if (event.button !== 0 || drawing.current) return;
          try {
            event.currentTarget.setPointerCapture(event.pointerId);
          } catch {
            // The pointer is already gone; its stroke ends with the next event.
          }
          drawing.current = { pointer: event.pointerId, start: event.timeStamp, points: [] };
          setTouched(true);
          // A quick hand can start before the first measurement above.
          const { width, height } = event.currentTarget.getBoundingClientRect();
          onSize({ width, height });
          onStart();
          add([event]);
        }}
        onPointerMove={(event) => {
          if (drawing.current?.pointer !== event.pointerId) return;
          const between = event.nativeEvent.getCoalescedEvents?.() ?? [];
          add(between.length ? between : [event]);
        }}
        onPointerUp={finish}
        onPointerCancel={finish}
      >
        <path d={saved} />
        <path ref={live} />
      </svg>
    </View>
  );
}
