import { useMemo } from 'react';
import { Image, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { Signature } from '../prescription';
import { signatureOutline } from './ink';
import { INK } from './style';

/** The signature as it is, for looking only. */
export function SignatureView({ signature }: { signature: Signature }) {
  const ink = useMemo(() => (signature.kind === 'strokes' ? signatureOutline(signature) : null), [signature]);
  return (
    <View accessible role="img" aria-label="Your signature" style={{ height: 120, padding: 8 }}>
      {signature.kind === 'picture' ? (
        <Image source={{ uri: signature.png }} resizeMode="contain" style={{ flex: 1 }} />
      ) : (
        ink && (
          <Svg width="100%" height="100%" viewBox={`${ink.x} ${ink.y} ${ink.width} ${ink.height}`}>
            <Path fill={INK} d={ink.path} />
          </Svg>
        )
      )}
    </View>
  );
}
