import type { ReactNode } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';

import type { Drug } from '../../drugs/pack';
import { usePrices } from '../../market/priceList';
import { lowestOf, ownPrice, pricesFor, type OwnPrice, type Prices } from '../../market/prices';
import type { PricePack } from '../../market/pricePack';
import { Badge } from '../../ui/Badge';
import { Button, IconButton } from '../../ui/Button';
import { Sheet } from '../../ui/Sheet';
import { Text } from '../../ui/Text';
import { space, themed } from '../../ui/tokens';
import { PricesFailed } from '../details/PricesPart';
import { day, ownText, pesos } from '../details/priceText';
import { ClassBadge, ExpiryBadge, GamotBadge } from '../search/DrugBadges';
import { addLabel, drugClass, drugTitle, names } from '../search/drugText';
import { takeOff, useAddDrug, useAdded } from '../search/useAddDrug';
import { hideComparison, togglePicked, useComparison, usePicked } from './compared';

/** How wide a sheet gets, see `public/index.html`. */
const SHEET = 560;

interface Priced {
  prices: Prices | undefined;
  own: OwnPrice | undefined;
}

export function CompareHost() {
  const open = useComparison();
  return open ? <CompareSheet /> : null;
}

/** The picked medicines side by side: what each costs first, then what they are. */
function CompareSheet() {
  const styles = useStyles();
  const drugs = usePicked();
  const { pack, failed } = usePrices();
  const { width } = useWindowDimensions();
  const priced = drugs.map((drug): Priced => {
    const prices = pack && pricesFor(pack, drug);
    return { prices, own: prices && ownPrice(prices) };
  });
  const lowest = lowestOf(priced.map(({ own }) => own));
  // Two fit beside each other on a phone. More are reached by scrolling sideways.
  const room = Math.min(width, SHEET) - space.l * 2;
  const cell = { width: Math.max((room - space.m * (drugs.length - 1)) / drugs.length, 148) };

  const row = (title: string, cells: ReactNode[], same?: string[]) => (
    <View role="row" key={title} style={styles.row}>
      <Text role="rowheader" variant="meta" tone="inkMuted">
        {title}
      </Text>
      <View role="presentation" style={styles.cells}>
        {cells.map((content, at) => (
          <View role="cell" key={at} style={cell}>
            {typeof content === 'string' ? (
              // What is the same for all steps back, so that the differences show.
              <Text variant={same && new Set(same).size > 1 ? 'label' : 'small'} tone={same && new Set(same).size > 1 ? 'ink' : 'inkMuted'} selectable>
                {content || 'Not in the list'}
              </Text>
            ) : (
              content
            )}
          </View>
        ))}
      </View>
    </View>
  );
  const fact = (title: string, of: (drug: Drug) => string) => {
    const said = drugs.map(of);
    return row(title, said, said.map((text) => text.toLowerCase().replace(/\s+/g, '')));
  };

  return (
    <Sheet visible title="Compare medicines" icon="compare" onClose={hideComparison}>
      {!pack && failed && <PricesFailed />}
      {/* As tall as its rows, so that the sheet scrolls down and this only sideways. */}
      <ScrollView horizontal style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ flexGrow: 1 }}>
        <View role="table" aria-label="Medicines side by side" style={{ flexGrow: 1 }}>
          <View role="row" style={[styles.cells, styles.head]}>
            {drugs.map((drug) => (
              <View role="columnheader" key={drugTitle(drug) + drug.reg} style={[cell, styles.name]}>
                <View style={styles.words}>
                  <Text variant="button" selectable>
                    {names(drug).name}
                  </Text>
                  <Text variant="label" tone="accent" selectable>
                    {names(drug).brand || 'Generic'}
                  </Text>
                </View>
                <IconButton plain icon="close" size="small" kind="ghost" label={`Take out: ${drugTitle(drug)}`} onPress={() => togglePicked(drug)} />
              </View>
            ))}
          </View>
          {pack && row('Price of this product', priced.map(({ own, prices }, at) => <Own key={at} {...{ own, prices, pack }} lowest={lowest.has(at)} />))}
          {pack && row('Same medicine and strength, other brands', priced.map(({ prices }, at) => <Others key={at} prices={prices} />))}
          {fact('Strength', ({ strength }) => strength)}
          {fact('Form', ({ form }) => form)}
          {row('Rx, OTC and GAMOT', drugs.map((drug) => (
            <View style={styles.badges}>
              <ClassBadge classification={drug.classification} />
              <GamotBadge drug={drug} />
              <ExpiryBadge drug={drug} />
            </View>
          )))}
          {fact('Class', drugClass)}
          {fact('Maker', ({ manufacturer }) => manufacturer)}
          {fact('Registration valid until', ({ expiry }) => expiry)}
          <View role="row" style={[styles.cells, styles.add]}>
            {drugs.map((drug) => (
              <View role="cell" key={drugTitle(drug) + drug.reg} style={cell}>
                <AddButton drug={drug} />
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
      <Text variant="small" tone="inkMuted">
        Prices change. Ask the pharmacy. A lower price per tablet can be for a lower strength.
      </Text>
    </Sheet>
  );
}

function Own({ own, prices, pack, lowest }: Priced & { pack: PricePack; lowest: boolean }) {
  const styles = useStyles();
  if (!own || !prices) return <Text variant="small" tone="inkMuted">No price found</Text>;
  const { amount, per } = ownText(own);
  const shops = [...new Set(prices.sameBrand.map(({ source }) => pack.sources[source]![0]))].join(', ');
  const read = prices.sameBrand.map((offer) => offer.read).sort()[0]!;
  return (
    <View style={styles.price}>
      <Text variant="strong">{amount}</Text>
      <Text variant="small" tone="inkMuted">
        {per}
      </Text>
      {lowest && <Badge text="Lowest" tone="success" />}
      <Text variant="meta" tone="inkMuted">{`${shops}, read ${day(read)}`}</Text>
    </View>
  );
}

function Others({ prices }: { prices: Prices | undefined }) {
  const [first] = prices?.otherBrands ?? [];
  return (
    <Text variant="small" tone={first ? 'ink' : 'inkMuted'}>
      {!first ? 'No price found' : first.perUnit === undefined ? `From ${pesos(first.price)} a pack` : `From ${pesos(first.perUnit)} per ${prices!.unit}`}
    </Text>
  );
}

function AddButton({ drug }: { drug: Drug }) {
  const added = useAdded(drug);
  const add = useAddDrug();
  return <Button title={added ? 'Added' : 'Add to Rx'} label={addLabel(drug, added)} kind={added ? 'added' : 'primary'} size="small" {...(added && { icon: 'check' as const })} onPress={() => (added ? void takeOff(drug) : add(drug))} />;
}

const useStyles = themed((c) => ({
  head: { paddingBottom: space.s },
  name: { flexDirection: 'row', alignItems: 'flex-start', gap: space.xs },
  words: { flex: 1, minWidth: 0 },
  row: { gap: 2, paddingVertical: space.s, borderTopWidth: 1, borderColor: c.line },
  cells: { flexDirection: 'row', gap: space.m },
  price: { alignItems: 'flex-start', gap: 2 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  add: { paddingTop: space.m, borderTopWidth: 1, borderColor: c.line },
}));
