import type { Signature } from '../prescription';
import { INK } from './style';
import { strokePath } from './svg';

/** The signature as it is, for looking only. */
export function SignatureView({ signature }: { signature: Signature }) {
  const style = { display: 'block', width: '100%', height: 120, objectFit: 'contain' } as const;
  if (signature.kind === 'picture') return <img src={signature.png} alt="Your signature" draggable={false} style={style} />;
  return (
    <svg role="img" aria-label="Your signature" viewBox={`0 0 ${signature.width} ${signature.height}`} style={style}>
      <path {...INK} d={signature.strokes.map(strokePath).join('')} />
    </svg>
  );
}
