import type { TextStyle } from 'react-native';

import type { Drug } from '../../drugs/pack';
import { usePrices } from '../../market/priceList';
import { ownPrice, pricesFor } from '../../market/prices';
import type { PricePack } from '../../market/pricePack';
import { Text } from '../../ui/Text';
import { ownText } from '../details/priceText';

type Said = ReturnType<typeof ownText> | undefined;
const known = new WeakMap<Drug, { pack: PricePack; said: Said }>();

function priceOf(pack: PricePack, drug: Drug): Said {
  const kept = known.get(drug);
  if (kept?.pack === pack) return kept.said;
  const prices = pricesFor(pack, drug);
  const own = prices && ownPrice(prices);
  const said = own && ownText(own);
  known.set(drug, { pack, said });
  return said;
}

/** What this very product costs. Nothing when no shop named it: the price of another brand would mislead. */
export function DrugPrice({ drug, style }: { drug: Drug; style?: TextStyle }) {
  const { pack } = usePrices();
  const said = pack && priceOf(pack, drug);
  if (!said) return null;
  return (
    <Text variant="meta" tone="inkMuted" style={style}>
      <Text variant="strong" tone="ink">
        {said.amount}
      </Text>
      {` ${said.per}`}
    </Text>
  );
}
