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
  ['about', 'About', 'about'],
];

interface NavigationProps {
  active: Tab;
  go: (tab: Tab) => void;
  /** `bar` stacks icon and label, `wide-bar` puts them side by side, `rail` stands at the left edge. */
  shape: 'bar' | 'wide-bar' | 'rail';
}

export function Navigation({ active, go, shape }: NavigationProps) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const count = useForm((rx) => rx.items.length);
  const rail = shape === 'rail';
  return (
    <View
      role={Platform.OS === 'web' ? 'navigation' : 'tablist'}
      aria-label="Main"
      style={rail ? styles.rail : [styles.bar, { paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}
    >
      {TABS.map(([tab, title, icon]) => (
        <TabButton key={tab} {...{ tab, title, icon, shape, go }} chosen={tab === active} count={tab === 'rx' ? count : 0} />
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
  const label = count ? `${title}, ${count} ${count === 1 ? 'medicine' : 'medicines'}` : title;
  // A real link in browsers, so the address, new tabs and history work as people expect.
  const platform =
    Platform.OS === 'web'
      ? ({ role: 'link', href: `#${tab}`, 'aria-current': chosen ? 'page' : undefined } as object)
      : ({ role: 'tab', 'aria-selected': chosen, onPress: () => go(tab) } as const);
  return (
    <Pressable {...platform} aria-label={label} style={[styles.tab, shape === 'rail' && styles.railTab, beside && styles.beside]}>
      {/* Without a view of its own, Android draws the marker without round corners once it is chosen. */}
      <View collapsable={false} style={[styles.indicator, beside && styles.besideIndicator, chosen && Platform.OS !== 'ios' && styles.chosen]}>
        <View>
          <Icon name={icon} size={24} color={chosen ? c.accent : c.inkMuted} />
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
  <Text variant="caption" tone={chosen ? 'accent' : 'inkMuted'} maxFontSizeMultiplier={1.5} style={chosen && { fontWeight: '700' }}>
    {title}
  </Text>
);

const useStyles = themed((c) => ({
  bar: { flexDirection: 'row', backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.line },
  rail: { width: 88, paddingTop: space.l, gap: space.m, backgroundColor: c.surface, borderRightWidth: 1, borderColor: c.line },
  tab: { flex: 1, minHeight: 60, paddingVertical: 6, alignItems: 'center', justifyContent: 'center', gap: 2, textDecorationLine: 'none' },
  railTab: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  beside: { minHeight: 56 },
  indicator: { minWidth: 56, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full },
  besideIndicator: { minHeight: TOUCH - 8, height: 'auto', flexDirection: 'row', gap: space.s, paddingHorizontal: space.l },
  chosen: { backgroundColor: c.accentSoft },
}));
