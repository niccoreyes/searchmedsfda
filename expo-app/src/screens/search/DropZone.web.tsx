import { useEffect, useState } from 'react';

import { showSnackbar } from '../../ui/Snackbar';
import { radius, space, useColors } from '../../ui/tokens';
import { loadCsv } from './loadCsv';

/** Takes a CSV file dropped anywhere on the page. */
export function DropZone() {
  const [over, setOver] = useState(false);
  const c = useColors();

  useEffect(() => {
    const files = (event: DragEvent) => !event.defaultPrevented && event.dataTransfer?.types.includes('Files');
    const enter = (event: DragEvent) => {
      if (!files(event)) return;
      event.preventDefault();
      setOver(true);
    };
    const leave = (event: DragEvent) => {
      if (!event.relatedTarget) setOver(false);
    };
    const drop = async (event: DragEvent) => {
      setOver(false);
      if (!files(event)) return;
      event.preventDefault();
      const file = event.dataTransfer!.files[0];
      if (!file) return;
      const { ok, message } = await loadCsv(file.name, () => file.text());
      showSnackbar({ text: message, tone: ok ? 'success' : 'danger' });
    };
    const events = { dragenter: enter, dragover: enter, dragleave: leave, drop };
    for (const [name, listener] of Object.entries(events)) document.addEventListener(name, listener as EventListener);
    return () => {
      for (const [name, listener] of Object.entries(events)) document.removeEventListener(name, listener as EventListener);
    };
  }, []);

  if (!over) return null;
  return (
    <div
      style={{
        position: 'fixed', inset: space.m, zIndex: 10, pointerEvents: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center',
        border: `2px dashed ${c.accent}`, borderRadius: radius.sheet, background: c.accentSoft, color: c.ink, font: '600 1rem system-ui, sans-serif',
      }}
    >
      Drop your CSV file to use it as the drug list
    </div>
  );
}
