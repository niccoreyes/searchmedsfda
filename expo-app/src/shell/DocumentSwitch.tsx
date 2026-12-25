import { Pressable, View } from 'react-native';

import { useForm } from '../form';
import { LIST, type Doc, type Route } from '../route.types';
import { Text } from '../ui/Text';
import { elevation, radius, space, themed, TOUCH } from '../ui/tokens';

const SIDES: Record<Doc, { list: string; form: string; unit: string }> = {
  rx: { list: 'Medicines', form: 'Prescription', unit: 'medicine' },
  labs: { list: 'Tests', form: 'Request', unit: 'test' },
};

/** Turns a document between its list and its form, on screens too narrow for both. */
export function DocumentSwitch({ doc, route, turn }: { doc: Doc; route: Route; turn: (route: Route) => void }) {
  const styles = useStyles();
  const count = useForm((rx) => (doc === 'rx' ? rx.items : rx.tests).length);
  const { list, form, unit } = SIDES[doc];
  const side = (to: Route, title: string, count = 0) => {
    const chosen = route === to;
    return (
      <Pressable
        role="tab"
        aria-selected={chosen}
        aria-label={count ? `${title}, ${count} ${unit}${count === 1 ? '' : 's'}` : title}
        onPress={() => !chosen && turn(to)}
        style={styles.target}
      >
        <View style={[styles.side, chosen && styles.chosen]}>
          <Text variant="label" numberOfLines={1} maxFontSizeMultiplier={1.3} style={[styles.title, chosen && styles.chosenTitle]}>
            {title}
          </Text>
          {count > 0 && (
            <View style={[styles.count, chosen && styles.chosenCount]}>
              <Text variant="caption" maxFontSizeMultiplier={1.3} style={[styles.countText, chosen && styles.chosenCountText]}>
                {count > 99 ? '99+' : count}
              </Text>
            </View>
          )}
        </View>
      </Pressable>
    );
  };
  return (
    <View style={styles.all}>
      <View style={styles.track} />
      <View role="tablist" aria-label={doc === 'rx' ? 'Rx' : 'Labs'} style={styles.sides}>
        {side(LIST[doc], list)}
        {side(doc, form, count)}
      </View>
    </View>
  );
}

const useStyles = themed((c) => ({
  all: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, maxWidth: 420, marginHorizontal: 'auto', justifyContent: 'center' },
  track: { position: 'absolute', left: 0, right: 0, top: 4, bottom: 4, borderRadius: radius.control, backgroundColor: 'rgba(0, 0, 0, 0.22)' },
  sides: { flexDirection: 'row', paddingHorizontal: 3 },
  // Higher than it looks, so that it is easy to hit at the top of the screen.
  target: { flex: 1, minWidth: 0, minHeight: TOUCH + 4, justifyContent: 'center' },
  side: { minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: space.xs, borderRadius: radius.control - 3 },
  chosen: { backgroundColor: '#ffffff', ...elevation.thumb },
  title: { flexShrink: 1, color: c.onHeader },
  chosenTitle: { color: '#0f766e', fontWeight: '600' },
  count: { minWidth: 20, alignItems: 'center', paddingHorizontal: 5, borderRadius: radius.full, backgroundColor: '#ffffff' },
  countText: { color: '#0f766e', fontWeight: '600' },
  chosenCount: { backgroundColor: '#0f766e' },
  chosenCountText: { color: '#ffffff' },
}));
