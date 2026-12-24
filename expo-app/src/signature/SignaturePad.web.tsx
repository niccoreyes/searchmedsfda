import { useRef, type PointerEvent } from 'react';
import { View } from 'react-native';

import type { InkPoint } from '../prescription';
import { PAD, toPoint } from './ink';
import type { SignaturePadProps } from './SignaturePad.types';
import { INK, usePadStyles } from './style';
import { strokePath } from './svg';

export function SignaturePad({ strokes, onStroke }: SignaturePadProps) {
  const styles = usePadStyles();
  const drawing = useRef<InkPoint[]>([]);
  const start = useRef(0);
  const path = useRef<SVGPathElement>(null);
  const saved = strokes.map(strokePath).join('');

  const add = (pad: Element, event: { clientX: number; clientY: number; timeStamp: number }) => {
    const box = pad.getBoundingClientRect();
    const at = { x: event.clientX - box.left, y: event.clientY - box.top, width: box.width, height: box.height };
    drawing.current.push(toPoint(at, event.timeStamp - start.current));
  };
  // Ink is written straight to the page while the pen moves; React hears about it at the end.
  const show = () => path.current?.setAttribute('d', saved + strokePath(drawing.current));
  const finish = () => {
    if (drawing.current.length) onStroke(drawing.current);
    drawing.current = [];
  };

  return (
    <View style={styles.pad}>
      <svg
        viewBox={`0 0 ${PAD.width} ${PAD.height}`}
        role="img"
        aria-label={strokes.length ? 'Signature pad, signed' : 'Signature pad, empty'}
        style={{ width: '100%', height: '100%', touchAction: 'none', cursor: 'crosshair', display: 'block' }}
        onPointerDown={(event: PointerEvent<SVGSVGElement>) => {
          if (event.button !== 0 || drawing.current.length) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          start.current = event.timeStamp;
          add(event.currentTarget, event);
          show();
        }}
        onPointerMove={(event) => {
          if (!drawing.current.length || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const between = event.nativeEvent.getCoalescedEvents?.() ?? [];
          for (const step of between.length ? between : [event.nativeEvent]) add(event.currentTarget, step);
          show();
        }}
        onPointerUp={finish}
        onPointerCancel={finish}
      >
        <path ref={path} d={saved} {...INK} />
      </svg>
    </View>
  );
}
