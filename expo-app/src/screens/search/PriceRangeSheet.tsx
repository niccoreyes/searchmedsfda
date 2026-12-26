import { useMemo, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import type { PricePack } from '../../market/pricePack';
import { byMaker, ends, type GenericPrices, type Variety } from '../../market/ranges';
import { Icon } from '../../ui/Icon';
import { Segmented } from '../../ui/Segmented';
import { Select } from '../../ui/Select';
import { Sheet } from '../../ui/Sheet';
import { Heading, Text } from '../../ui/Text';
import { breakpoint, radius, space, themed, TOUCH, useColors } from '../../ui/tokens';
import { brandName, day, pesos, rangeText, unitText } from '../details/priceText';

type Side = 'forms' | 'makers';

interface PriceRangeSheetProps {
  pack: PricePack;
  prices: GenericPrices;
  /** The strength and form that was searched for. */
  first?: string;
  onClose: () => void;
}

/** What one generic costs, drawn to scale: across its strengths and forms, and across the makers of one of them. */
export function PriceRangeSheet({ pack, prices, first, onClose }: PriceRangeSheetProps) {
  const [view, setView] = useState<Side>(first ? 'makers' : 'forms');
  const [key, setKey] = useState(first ?? mostBrands(prices.varieties).key);
  const [from, to] = prices.read;
  return (
    <Sheet visible title={`${prices.name} prices`} icon="peso" onClose={onClose}>
      <Segmented
        id="price-range-view"
        label="Show prices by"
        hideLabel
        options={[{ value: 'forms', title: 'Strength and form' }, { value: 'makers', title: 'Manufacturer' }]}
        value={view}
        onChange={setView}
      />
      {view === 'forms' ? (
        <Forms
          varieties={prices.varieties}
          onPick={(picked) => {
            setKey(picked);
            setView('makers');
          }}
        />
      ) : (
        <Makers {...{ pack, onPick: setKey }} varieties={prices.varieties} chosen={prices.varieties.find((one) => one.key === key)!} />
      )}
      <Text variant="small" tone="inkMuted">
        {`Each dot is a price at ${prices.sellers.join(', ').replace(/, ([^,]*)$/, ' and $1')}, read ${from === to ? day(from) : `${day(from)} to ${day(to)}`}. Prices change. Ask the pharmacy.`}
        {prices.leftOut > 0 && ` ${prices.leftOut === 1 ? 'One price is' : `${prices.leftOut} prices are`} left out because the pack size is not stated.`}
      </Text>
    </Sheet>
  );
}

const mostBrands = (varieties: Variety[]) => varieties.reduce((best, next) => (next.brands.length > best.brands.length ? next : best));

function Forms({ varieties, onPick }: { varieties: Variety[]; onPick: (key: string) => void }) {
  const styles = useStyles();
  return [...new Set(varieties.map(({ form }) => form))].map((form) => {
    const those = varieties.filter((one) => one.form === form);
    const most = ends(those).high;
    return (
      <View key={form}>
        <View style={styles.title}>
          <Heading level={3}>{form}</Heading>
          <Text variant="meta" tone="inkMuted">{unitText(those[0]!.unit)}</Text>
        </View>
        <View role="list" aria-label={form}>
          {those.map((one) => {
            const count = `${one.brands.length} ${one.brands.length === 1 ? 'brand' : 'brands'}`;
            return (
              <View role="listitem" key={one.key}>
                <Pressable
                  role="button"
                  aria-label={`${one.strength} ${form}, ${rangeText(one, one.unit)}, ${count}. Show manufacturers`}
                  onPress={() => onPick(one.key)}
                  style={({ pressed }) => [styles.press, pressed && styles.pressed]}
                >
                  <Range title={one.strength} detail={count} range={one} dots={one.brands} most={most} next />
                </Pressable>
              </View>
            );
          })}
        </View>
      </View>
    );
  });
}

function Makers({ pack, varieties, chosen, onPick }: { pack: PricePack; varieties: Variety[]; chosen: Variety; onPick: (key: string) => void }) {
  const styles = useStyles();
  const makers = useMemo(() => byMaker(pack, chosen), [pack, chosen]);
  return (
    <View style={{ gap: space.s }}>
      <Select
        id="price-range-variety"
        label="Strength and form"
        options={varieties.map((one) => ({ value: one.key, title: `${one.strength}, ${one.form.toLowerCase()}` }))}
        value={chosen.key}
        onChange={onPick}
      />
      <View>
        <Text variant="label">{rangeText(chosen, chosen.unit)}</Text>
        {chosen.ceiling !== undefined && (
          <Text variant="meta" tone="inkMuted">{`Highest price the government allows: ${pesos(chosen.ceiling)}`}</Text>
        )}
      </View>
      <View role="list" aria-label="Manufacturers, lowest price first">
        {makers.map(({ maker, several, brands, low, high }) => (
          <View role="listitem" key={maker + brands.join()} style={styles.row}>
            <Range
              title={brands.map(brandName).join(', ') || 'No brand named'}
              detail={maker || (several ? 'Several manufacturers' : 'Manufacturer not known')}
              range={{ low, high }}
              dots={chosen.brands.filter(({ brand }) => (brands.length ? brands.includes(brand) : !brand))}
              most={chosen.high}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

interface Ends {
  low: number;
  high: number;
}

/** A line from the lowest to the highest price on a scale from zero, with the words that say the same. */
function Range({ title, detail, range, dots, most, next }: { title: string; detail: string; range: Ends; dots: Ends[]; most: number; next?: boolean }) {
  const styles = useStyles();
  const c = useColors();
  const wide = useWindowDimensions().width >= breakpoint.medium;
  const at = (amount: number) => `${(amount / most) * 100}%` as const;
  const amount = (
    <Text variant="strong" style={styles.amount}>
      {rangeText(range)}
    </Text>
  );
  const track = (
    <View aria-hidden style={[styles.track, wide && styles.beside]}>
      <View style={styles.rail} />
      <View style={[styles.span, { left: at(range.low), width: at(range.high - range.low) }]} />
      {[...new Set(dots.flatMap(({ low, high }) => [low, high]))].map((price) => (
        <View key={price} style={[styles.dot, { left: at(price) }]} />
      ))}
    </View>
  );
  const words = (
    <View style={[styles.words, wide && styles.column]}>
      <Text variant="label">{title}</Text>
      <Text variant="meta" tone="inkMuted">{detail}</Text>
    </View>
  );
  return (
    <View style={styles.range}>
      <View style={styles.body}>
        <View style={styles.across}>
          {words}
          {wide && track}
          <View style={wide && styles.end}>{amount}</View>
        </View>
        {!wide && track}
      </View>
      {next && <Icon name="next" size={16} color={c.inkFaint} />}
    </View>
  );
}

const DOT = 10;

const useStyles = themed((c) => ({
  title: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.s },
  press: { minHeight: TOUCH, justifyContent: 'center', paddingVertical: space.s, borderBottomWidth: 1, borderColor: c.line },
  pressed: { backgroundColor: c.sunken },
  row: { paddingVertical: space.s, borderBottomWidth: 1, borderColor: c.line },
  range: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  body: { flex: 1, minWidth: 0, gap: 6 },
  across: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  words: { flex: 1, minWidth: 0 },
  column: { flexGrow: 0, flexShrink: 0, flexBasis: 176 },
  end: { width: 124 },
  amount: { textAlign: 'right' },
  // Dots at the very ends stay inside.
  track: { height: DOT + 4, marginHorizontal: DOT / 2 },
  beside: { flex: 1 },
  rail: { position: 'absolute', left: -DOT / 2, right: -DOT / 2, top: DOT / 2 + 1, height: 2, borderRadius: radius.full, backgroundColor: c.line },
  span: { position: 'absolute', top: DOT / 2, height: 4, borderRadius: radius.full, backgroundColor: c.accentLine },
  dot: { position: 'absolute', top: 2, width: DOT, height: DOT, marginLeft: -DOT / 2, borderRadius: radius.full, backgroundColor: c.accent, borderWidth: 1, borderColor: c.surface },
}));
