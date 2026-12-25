import { ScrollView, useWindowDimensions, View } from 'react-native';

import { useGamotList } from '../../market/list';
import type { Filters as FilterState } from '../../drugs/query';
import { Chip } from '../../ui/Chip';
import type { IconName } from '../../ui/icons';
import { breakpoint, space } from '../../ui/tokens';
import { setSearchOptions, useSearchOptions } from './options';

const LOCK: [IconName, IconName] = ['lock-open', 'lock-closed'];
const EYE: [IconName, IconName] = ['eye-closed', 'eye-open'];

const CHIPS: { key: keyof FilterState; title: string; label: string; icons: [IconName, IconName]; excludes?: keyof FilterState }[] = [
  { key: 'onlyRx', title: 'Rx', label: 'Rx only, prescription medicines', icons: LOCK, excludes: 'onlyOtc' },
  { key: 'onlyOtc', title: 'OTC', label: 'OTC only, over-the-counter medicines', icons: LOCK, excludes: 'onlyRx' },
  { key: 'onlyGeneric', title: 'Generic', label: 'Generic only, without a brand name', icons: LOCK },
  { key: 'onlyGamot', title: 'GAMOT', label: 'GAMOT only, on the PhilHealth YAKAP GAMOT list', icons: LOCK },
  { key: 'showVet', title: 'Vet', label: 'Vet, show veterinary products', icons: EYE },
  { key: 'showSupplement', title: 'Supplements', label: 'Supplements, show them', icons: EYE },
  { key: 'showDevice', title: 'Devices', label: 'Devices, show medical devices', icons: EYE },
];

/** One line that scrolls on narrow screens, so that results stay near the top. */
export function Filters() {
  const options = useSearchOptions();
  const narrow = useWindowDimensions().width < breakpoint.medium;
  const gamot = useGamotList();
  const chips = CHIPS.filter(({ key }) => key !== 'onlyGamot' || gamot).map(({ key, title, label, icons, excludes }) => (
    <Chip
      key={key}
      title={title}
      label={label}
      icons={icons}
      selected={options[key]}
      onChange={(selected) => setSearchOptions({ [key]: selected, ...(selected && excludes && { [excludes]: false }) })}
    />
  ));
  const cheapest = options.sort === 'price' && !options.descending;
  chips.unshift(<Chip key="price" title="Lowest price" label="Lowest price first" icons={['arrow-up', 'check']} selected={cheapest} onChange={(on) => setSearchOptions({ sort: on ? 'price' : 'best', descending: false })} />);
  return (
    <View role="group" aria-label="Filters">
      {narrow ? (
        // The padding holds the focus ring and touches just beside the chips. The row runs to the edges of the screen.
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: space.s, paddingHorizontal: space.l }} style={{ marginVertical: -space.s, marginHorizontal: -space.l }}>
          {chips}
        </ScrollView>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>{chips}</View>
      )}
    </View>
  );
}
