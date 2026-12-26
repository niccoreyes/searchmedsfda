import { useMemo, useState } from 'react';
import { View } from 'react-native';

import type { Drug } from '../../drugs/pack';
import { loadPrices, usePrices } from '../../market/priceList';
import { pricesFor, type Offer } from '../../market/prices';
import type { PricePack } from '../../market/pricePack';
import { Button } from '../../ui/Button';
import { Heading, Text } from '../../ui/Text';
import { space, themed } from '../../ui/tokens';
import { brandName, day, packText, pesos } from './priceText';

/** Other brands shown before the rest is asked for. */
const FIRST = 6;

export function PricesPart({ drug }: { drug: Drug }) {
  const { pack, failed } = usePrices();
  const prices = useMemo(() => pack && pricesFor(pack, drug), [pack, drug]);
  const sold = prices && prices.sameBrand.length + prices.otherBrands.length > 0;
  const branded = !!prices?.brand && !prices.house;
  const own = prices?.house ? `Sold as ${brandName(prices.brand)}` : 'This brand';
  return (
    <View style={{ gap: space.m }}>
      <View style={{ gap: 2 }}>
        <Heading level={3}>Prices</Heading>
        {failed ? (
          <PricesFailed />
        ) : !pack ? (
          <Text variant="small" tone="inkMuted">
            Reading the prices…
          </Text>
        ) : (
          <Text variant="small" tone="inkMuted">
            {sold ? 'Prices change. Ask the pharmacy.' : `No price found for this medicine and strength at ${sellers(pack)}. Ask the pharmacy.`}
          </Text>
        )}
      </View>
      {pack && prices && (
        <>
          {sold && branded && !prices.sameBrand.length && (
            <Text variant="small">No price found for this brand.</Text>
          )}
          {prices.anyMaker && prices.sameBrand.length > 0 && (
            <Text variant="small">This brand is registered from more than one maker. The shops do not say whose they sell.</Text>
          )}
          <Group title={own} offers={prices.sameBrand} {...{ pack, unit: prices.unit }} />
          <Group title={prices.brand ? 'Same medicine and strength, other brands' : 'This medicine and strength, all brands'} offers={prices.otherBrands} brands {...{ pack, unit: prices.unit }} />
          <Group title="Highest price the government allows" offers={prices.government} {...{ pack, unit: prices.unit }} />
        </>
      )}
    </View>
  );
}

export const PricesFailed = () => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s }}>
    <Text variant="small" role="alert">
      The prices could not be read.
    </Text>
    <Button title="Try again" size="small" onPress={() => void loadPrices()} />
  </View>
);

const sellers = (pack: PricePack) =>
  Object.values(pack.sources)
    .filter(([, kind]) => kind !== 'government')
    .map(([name]) => name)
    .join(', ')
    .replace(/, ([^,]*)$/, ' or $1');

interface GroupProps {
  title: string;
  offers: Offer[];
  pack: PricePack;
  unit: string;
  /** The brands differ, so each row begins with its own. */
  brands?: boolean;
}

function Group({ title, offers, pack, unit, brands = false }: GroupProps) {
  const [all, setAll] = useState(false);
  const styles = useStyles();
  if (!offers.length) return null;
  const rows = all || offers.length <= FIRST + 1 ? offers : offers.slice(0, FIRST);
  return (
    <View>
      <Text role="heading" aria-level={4} variant="button">
        {title}
      </Text>
      <View role="list" aria-label={title}>
        {rows.map((offer, at) => (
          <Row key={at} source={pack.sources[offer.source]![0]} {...{ offer, unit, brands }} />
        ))}
      </View>
      {rows.length < offers.length && <Button title={`Show all ${offers.length}`} label={`Show all ${offers.length}: ${title}`} kind="ghost" size="small" onPress={() => setAll(true)} />}
    </View>
  );
}

function Row({ offer, unit, source, brands }: { offer: Offer; unit: string; source: string; brands: boolean }) {
  const styles = useStyles();
  const { brand, title, price, perUnit, promo, read } = offer;
  return (
    <View role="listitem" style={styles.row}>
      <View style={styles.what}>
        {brands && (
          <Text variant="label" tone={brand ? 'accent' : 'ink'}>
            {brandName(brand) || 'No brand named'}
          </Text>
        )}
        <Text variant={brands ? 'small' : 'label'}>{source}</Text>
        <Text variant="meta" tone="inkMuted">{title}</Text>
        <Text variant="meta" tone="inkMuted">{`Read ${day(read)}`}</Text>
      </View>
      <View style={styles.price}>
        {perUnit !== undefined && (
          <Text variant="strong" style={styles.right}>
            {pesos(perUnit)}
            <Text variant="small" tone="inkMuted">{` per ${unit}`}</Text>
          </Text>
        )}
        <Text variant={perUnit === undefined ? 'strong' : 'small'} tone={perUnit === undefined ? 'ink' : 'inkMuted'} style={styles.right}>
          {packText(offer, unit)}
        </Text>
        {promo !== undefined && (
          <Text variant="meta" tone="inkMuted" style={styles.right}>{`On offer that day: ${pesos(promo)}, regular ${pesos(price)}`}</Text>
        )}
      </View>
    </View>
  );
}

const useStyles = themed((c) => ({
  row: { flexDirection: 'row', flexWrap: 'wrap', columnGap: space.m, paddingVertical: space.s, borderBottomWidth: 1, borderColor: c.line },
  what: { flexGrow: 1, flexShrink: 1, flexBasis: 150, minWidth: 0 },
  price: { flexShrink: 1, maxWidth: '100%', marginLeft: 'auto', alignItems: 'flex-end' },
  right: { textAlign: 'right' },
}));
