import { useMemo } from 'react';

import type { Signature } from '../prescription';
import { signatureOutline } from './ink';
import { INK } from './style';

/** The signature as it is, for looking only. */
export function SignatureView({ signature }: { signature: Signature }) {
  const ink = useMemo(() => (signature.kind === 'strokes' ? signatureOutline(signature) : null), [signature]);
  const style = { boxSizing: 'border-box', display: 'block', width: '100%', height: 120, padding: 8, objectFit: 'contain' } as const;
  if (signature.kind === 'picture') return <img src={signature.png} alt="Your signature" draggable={false} style={style} />;
  if (!ink) return null;
  return (
    <svg role="img" aria-label="Your signature" viewBox={`${ink.x} ${ink.y} ${ink.width} ${ink.height}`} style={style}>
      <path fill={INK} d={ink.path} />
    </svg>
  );
}
