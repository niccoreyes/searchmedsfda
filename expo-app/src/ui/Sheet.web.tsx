import { useEffect, useId, useRef, type PointerEvent } from 'react';
import { View } from 'react-native';

import type { SheetProps } from './Sheet.types';
import { SheetHeader } from './SheetHeader';
import { space, useColors } from './tokens';

/** How far down a sheet has to be pulled before letting go closes it. */
const FAR_ENOUGH = 90;

/**
 * The browser's own dialog, which keeps the focus inside, closes on Escape and gives the focus back.
 * `public/index.html` places it: from the bottom on phones, centred from 600 px, and still for
 * people who asked for less movement.
 */
export function Sheet({ visible, title, icon, onClose, done, full = false, footer, part, children }: SheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pulled = useRef<{ from: number; by: number }>(undefined);
  const id = useId();
  const { surface, ink, line } = useColors();

  useEffect(() => {
    if (!visible) return;
    const opener = document.activeElement;
    dialog.current?.showModal();
    // The sheet itself takes the focus, so that no button is ringed before anything was pressed.
    dialog.current?.focus();
    return () => {
      // Not to a field, which would bring the keyboard of a phone back.
      if (document.activeElement === document.body && opener?.matches('button, a')) (opener as HTMLElement).focus({ preventScroll: true });
    };
  }, [visible]);

  if (!visible) return null;
  const pull = full
    ? {}
    : {
        onPointerDown: (event: PointerEvent) => {
          // From 600 px the sheet is a window in the middle, with nowhere to be pulled to.
          if (event.pointerType !== 'mouse' && window.innerWidth < 600) pulled.current = { from: event.clientY, by: 0 };
        },
        onPointerMove: (event: PointerEvent) => {
          if (!pulled.current) return;
          const by = Math.max(0, event.clientY - pulled.current.from);
          if (by > 6) event.currentTarget.setPointerCapture(event.pointerId);
          pulled.current.by = by;
          dialog.current!.style.translate = `0 ${by}px`;
        },
        onPointerUp: () => {
          const by = pulled.current?.by ?? 0;
          pulled.current = undefined;
          if (by > FAR_ENOUGH) onClose();
          else if (dialog.current) dialog.current.style.translate = '';
        },
        onPointerCancel: () => {
          pulled.current = undefined;
          if (dialog.current) dialog.current.style.translate = '';
        },
      };
  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      aria-labelledby={id}
      className={full ? 'sheet full' : 'sheet'}
      style={{ background: surface, color: ink }}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        if (!full && event.target === event.currentTarget) onClose();
      }}
    >
      <div className="grip" {...pull}>
        <SheetHeader id={id} title={title} onClose={onClose} {...(icon && { icon })} {...(done && { done })} />
      </div>
      <View key={part} style={full ? FULL : CONTENT}>{children}</View>
      {footer && <View style={[FOOTER, { borderColor: line }]}>{footer}</View>}
    </dialog>
  );
}

const CONTENT = { flexShrink: 1, minHeight: 0, overflow: 'scroll', padding: space.l, paddingTop: 0, gap: space.m } as const;
const FULL = { flex: 1, padding: space.l, paddingTop: 0, gap: space.m } as const;
const FOOTER = { flexShrink: 0, paddingHorizontal: space.l, paddingVertical: space.m, borderTopWidth: 1 } as const;
