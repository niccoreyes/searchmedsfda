import { useEffect, useId, useRef } from 'react';
import { View } from 'react-native';

import type { SheetProps } from './Sheet.types';
import { SheetHeader } from './SheetHeader';
import { space, useColors } from './tokens';

/**
 * The browser's own dialog, which keeps the focus inside, closes on Escape and gives the focus back.
 * `public/index.html` places it: from the bottom on phones, centred from 600 px, and still for
 * people who asked for less movement.
 */
export function Sheet({ visible, title, onClose, done, full = false, children }: SheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const { surface, ink } = useColors();

  useEffect(() => {
    if (visible) dialog.current?.showModal();
  }, [visible]);

  if (!visible) return null;
  return (
    <dialog
      ref={dialog}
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
      <SheetHeader id={id} title={title} onClose={onClose} {...(done && { done })} />
      <View style={full ? FULL : CONTENT}>{children}</View>
    </dialog>
  );
}

const CONTENT = { overflow: 'scroll', padding: space.l, paddingTop: space.xs, gap: space.m } as const;
const FULL = { flex: 1, padding: space.l, paddingTop: space.xs, gap: space.m } as const;
