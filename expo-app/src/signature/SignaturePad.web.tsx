import { useRef, type PointerEvent } from 'react';
import { unstable_createElement, View } from 'react-native';

import { form, useForm } from '../form';
import { SIGNATURE_HEIGHT, SIGNATURE_WIDTH } from '../prescription';
import { extendStroke, startStroke, toPoint } from './ink';
import { padStyle } from './style';

export function SignaturePad() {
  const saved = useForm((rx) => rx.signature);
  const drawing = useRef<string | null>(null);
  const path = useRef<SVGPathElement>(null);

  const pointAt = (event: { clientX: number; clientY: number }, pad: Element) => {
    const box = pad.getBoundingClientRect();
    return toPoint(event.clientX - box.left, event.clientY - box.top, box.width, box.height);
  };
  // Ink is written straight to the page while the pen moves; the form hears about it at the end.
  const show = () => path.current?.setAttribute('d', saved + drawing.current);
  const finish = () => {
    if (drawing.current === null) return;
    form.update({ signature: saved + drawing.current });
    drawing.current = null;
  };

  return (
    <View style={padStyle.pad}>
      {unstable_createElement('svg', {
          viewBox: `0 0 ${SIGNATURE_WIDTH} ${SIGNATURE_HEIGHT}`,
          role: 'img',
          'aria-label': saved ? 'Signature pad, signed' : 'Signature pad, empty',
          style: { width: '100%', height: '100%', touchAction: 'none', cursor: 'crosshair', display: 'block' },
          onPointerDown: (event: PointerEvent<SVGSVGElement>) => {
            if (event.button !== 0 || drawing.current !== null) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drawing.current = startStroke(pointAt(event, event.currentTarget));
            show();
          },
          onPointerMove: (event: PointerEvent<SVGSVGElement>) => {
            if (drawing.current === null || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
            const native = event.nativeEvent;
            const between = native.getCoalescedEvents?.() ?? [];
            for (const step of between.length ? between : [native]) {
              drawing.current += extendStroke(pointAt(step, event.currentTarget));
            }
            show();
          },
          onPointerUp: finish,
          onPointerCancel: finish,
          children: (
        <path
          ref={path}
          d={saved}
          fill="none"
          stroke="#111"
          strokeWidth={4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
          ),
        })}
    </View>
  );
}
