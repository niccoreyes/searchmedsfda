import { Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useForm } from '../form';
import type { Tab } from '../route.types';
import { CountBadge } from '../ui/Badge';
import { Icon } from '../ui/Icon';
import type { IconName } from '../ui/icons';
import { Text } from '../ui/Text';
import { radius, space, themed, TOUCH, useColors } from '../ui/tokens';

const TABS: [Tab, string, IconName][] = [
  ['search', 'Search', 'search'],
  ['rx', 'Rx', 'logo'],
  ['labs', 'Labs', 'labs'],
  ['about', 'About', 'about'],
];

interface NavigationProps {
  active: Tab;
  go: (tab: Tab) => void;
  /** `bar` stacks icon and label, `wide-bar` puts them side by side, `rail` stands at the left edge. */
  shape: 'bar' | 'wide-bar' | 'rail';
}

/** One entry for each kind of document. Only phones and small tablets need Search apart: wider screens show it beside the prescription. */
export function Navigation({ active, go, shape }: NavigationProps) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const medicines = useForm((rx) => rx.items.length);
  const tests = useForm((rx) => rx.tests.length);
  const rail = shape === 'rail';
  return (
    <View
      role={Platform.OS === 'web' ? 'navigation' : 'tablist'}
      aria-label="Main"
      style={rail ? styles.rail : [styles.bar, { paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}
    >
      {TABS.filter(([tab]) => !rail || tab !== 'search').map(([tab, title, icon]) => (
        <TabButton
          key={tab}
          {...{ tab, title, icon, shape, go }}
          chosen={tab === active || (rail && tab === 'rx' && active === 'search')}
          count={tab === 'rx' ? medicines : tab === 'labs' ? tests : 0}
        />
      ))}
    </View>
  );
}

interface TabButtonProps extends Pick<NavigationProps, 'go' | 'shape'> {
  tab: Tab;
  title: string;
  icon: IconName;
  chosen: boolean;
  count: number;
}

function TabButton({ tab, title, icon, chosen, count, shape, go }: TabButtonProps) {
  const styles = useStyles();
  const c = useColors();
  const beside = shape === 'wide-bar';
  const unit = tab === 'labs' ? 'test' : 'medicine';
  const label = count ? `${title}, ${count} ${unit}${count === 1 ? '' : 's'}` : title;
  // A real link in browsers, so the address, new tabs and history work as people expect.
  const platform =
    Platform.OS === 'web'
      ? ({ role: 'link', href: `#${tab}`, 'aria-current': chosen ? 'page' : undefined } as object)
      : ({ role: 'tab', 'aria-selected': chosen, onPress: () => go(tab) } as const);
  return (
    <Pressable {...platform} aria-label={label} style={[styles.tab, shape === 'rail' && styles.railTab, beside && styles.beside]}>
      {/* Without a view of its own, Android draws the marker without round corners once it is chosen. */}
      <View collapsable={false} style={[styles.indicator, beside && styles.besideIndicator, chosen && styles.chosen]}>
        <View>
          <Icon name={icon} size={24} color={chosen ? c.accent : c.inkFaint} />
          {count > 0 && <CountBadge count={count} />}
        </View>
        {beside && <TabTitle {...{ title, chosen }} />}
      </View>
      {!beside && <TabTitle {...{ title, chosen }} />}
    </Pressable>
  );
}

const TabTitle = ({ title, chosen }: { title: string; chosen: boolean }) => (
  // Larger text would push the labels out of the bar. The spoken label is not affected.
  <Text variant="caption" tone={chosen ? 'accent' : 'inkFaint'} maxFontSizeMultiplier={1.5} style={chosen && { fontWeight: '600' }}>
    {title}
  </Text>
);

const useStyles = themed((c) => ({
  bar: { flexDirection: 'row', backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.line },
  rail: { width: 88, paddingTop: space.l, gap: space.m, backgroundColor: c.surface, borderRightWidth: 1, borderColor: c.line },
  tab: { flex: 1, minHeight: 54, paddingVertical: 4, alignItems: 'center', justifyContent: 'center', gap: 2, textDecorationLine: 'none' },
  railTab: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  beside: { minHeight: 56 },
  indicator: { minWidth: 56, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full },
  chosen: { backgroundColor: c.accentSoft },
  besideIndicator: { minHeight: TOUCH - 8, height: 'auto', flexDirection: 'row', gap: space.s, paddingHorizontal: space.l },
}));
