import { qrPath } from './qr';

/** Black on white in both appearances: many cameras cannot read a reversed code. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { size, path } = qrPath(text);
  return (
    <svg role="img" aria-label={label} width={200} height={200} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" style={{ flexShrink: 0, alignSelf: 'center', maxWidth: '100%' }}>
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
