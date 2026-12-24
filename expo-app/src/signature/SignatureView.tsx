import { Image, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import type { Signature } from '../prescription';
import { INK } from './style';
import { strokePath } from './svg';

/** The signature as it is, for looking only. */
export function SignatureView({ signature }: { signature: Signature }) {
  return (
    <View accessible role="img" aria-label="Your signature" style={{ height: 120 }}>
      {signature.kind === 'picture' ? (
        <Image source={{ uri: signature.png }} resizeMode="contain" style={{ flex: 1 }} />
      ) : (
        <Svg width="100%" height="100%" viewBox={`0 0 ${signature.width} ${signature.height}`}>
          <Path {...INK} d={signature.strokes.map(strokePath).join('')} />
        </Svg>
      )}
    </View>
  );
}
