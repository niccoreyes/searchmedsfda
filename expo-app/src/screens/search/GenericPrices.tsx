import { lazy, Suspense, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { usePrices } from '../../market/priceList';
import { commonest, ends, genericOf, rangesOf } from '../../market/ranges';
import { Icon } from '../../ui/Icon';
import { Text } from '../../ui/Text';
import { radius, space, themed, TOUCH, useColors } from '../../ui/tokens';
import { rangeText } from '../details/priceText';
import type { Found } from './useDrugSearch';

const PriceRangeSheet = lazy(() => import('./PriceRangeSheet').then((m) => ({ default: m.PriceRangeSheet })));

/** What the generic that was searched for costs across its brands, in one line. The rest is a tap away. */
export function GenericPrices({ found }: { found: Found | undefined }) {
  const styles = useStyles();
  const c = useColors();
  const { pack } = usePrices();
  const [open, setOpen] = useState(false);
  const query = found?.query;
  const rows = found?.result.rows;
  const about = useMemo(() => {
    const generic = pack && query && rows ? genericOf(pack, query, rows) : undefined;
    const prices = generic && rangesOf(pack!, generic.names);
    return prices && { prices, one: prices.varieties.find(({ key }) => key === generic.key) };
  }, [pack, query, rows]);
  if (!pack || !about) return null;
  const { prices, one } = about;
  const shown = one ? [one] : commonest(prices.varieties);
  // One brand is no range, and its card says what it costs.
  if (new Set(shown.flatMap(({ brands }) => brands.map(({ brand }) => brand))).size < 2) return null;
  const title = one ? `${prices.name} ${one.strength}` : prices.name;
  const range = rangeText(ends(shown), shown[0]!.unit);
  const kinds = prices.varieties.length;
  const oneForm = new Set(prices.varieties.map(({ form }) => form)).size === 1;
  const count = one ? `${one.brands.length} brands` : `${kinds} ${oneForm ? 'strength' : 'kind'}${kinds === 1 ? '' : 's'}`;
  return (
    <>
      <Pressable role="button" aria-label={`Price range of ${title}: ${range}, ${count}`} onPress={() => setOpen(true)} style={({ pressed }) => [styles.line, pressed && styles.pressed]}>
        <Icon name="peso" size={18} color={c.accent} />
        <View style={styles.words}>
          <Text variant="label" numberOfLines={1}>{title}</Text>
          <Text variant="meta" tone="inkMuted">
            <Text variant="strong">{range.split(' ')[0]}</Text>
            {` ${range.split(' ').slice(1).join(' ')} · ${count}`}
          </Text>
        </View>
        <Icon name="next" size={18} color={c.inkMuted} />
      </Pressable>
      {open && (
        <Suspense fallback={null}>
          <PriceRangeSheet {...{ pack, prices }} {...(one && { first: one.key })} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}

const useStyles = themed((c) => ({
  line: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: TOUCH, paddingHorizontal: space.m, paddingVertical: 6, borderRadius: radius.control, backgroundColor: c.sunken },
  pressed: { backgroundColor: c.line },
  words: { flex: 1, minWidth: 0 },
}));
