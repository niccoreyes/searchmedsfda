import { Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tappedAgain } from '../again';
import { useForm } from '../form';
import type { Route, Tab } from '../route.types';
import { CountBadge } from '../ui/Badge';
import { Icon } from '../ui/Icon';
import type { IconName } from '../ui/icons';
import { Text } from '../ui/Text';
import { radius, space, themed, TOUCH, useColors } from '../ui/tokens';

const TABS: [Tab, string, IconName][] = [
  ['rx', 'Rx', 'logo'],
  ['labs', 'Labs', 'labs'],
  ['about', 'About', 'about'],
];

interface NavigationProps {
  active: Tab;
  route: Route;
  /** The screen each tab leads to: the side of the document that was last in use. */
  targets: Record<Tab, Route>;
  /** The number is already shown at the top. */
  hideCount?: boolean;
  go: (route: Route) => void;
  /** `bar` stacks icon and label, `wide-bar` puts them side by side, `rail` stands at the left edge. */
  shape: 'bar' | 'wide-bar' | 'rail';
}

/** One entry for each kind of document, the same on every screen. */
export function Navigation({ active, route, targets, hideCount, go, shape }: NavigationProps) {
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
      {TABS.map(([tab, title, icon]) => (
        <TabButton
          key={tab}
          {...{ tab, title, icon, shape, go }}
          to={targets[tab]}
          chosen={tab === active}
          here={targets[tab] === route}
          marked={!(hideCount && tab === active)}
          count={tab === 'rx' ? medicines : tab === 'labs' ? tests : 0}
        />
      ))}
    </View>
  );
}

interface TabButtonProps extends Pick<NavigationProps, 'go' | 'shape'> {
  tab: Tab;
  to: Route;
  marked: boolean;
  title: string;
  icon: IconName;
  chosen: boolean;
  /** Its screen is the one on show. */
  here: boolean;
  count: number;
}

function TabButton({ tab, to, marked, title, icon, chosen, here, count, shape, go }: TabButtonProps) {
  const styles = useStyles();
  const c = useColors();
  const beside = shape === 'wide-bar';
  const unit = tab === 'labs' ? 'test' : 'medicine';
  const label = count ? `${title}, ${count} ${unit}${count === 1 ? '' : 's'}` : title;
  // A real link in browsers, so the address, new tabs and history work as people expect.
  const platform =
    Platform.OS === 'web'
      ? ({ role: 'link', href: `#${to}`, 'aria-current': chosen ? 'page' : undefined, ...(here && { onPress: tappedAgain }) } as object)
      : ({ role: 'tab', 'aria-selected': chosen, onPress: () => (here ? tappedAgain() : go(to)) } as const);
  return (
    <Pressable {...platform} aria-label={label} style={[styles.tab, shape === 'rail' && styles.railTab, beside && styles.beside]}>
      {/* Without a view of its own, Android draws the marker without round corners once it is chosen. */}
      <View collapsable={false} style={[styles.indicator, beside && styles.besideIndicator, chosen && styles.chosen]}>
        <View>
          <Icon name={icon} size={24} color={chosen ? c.accent : c.inkFaint} />
          {marked && count > 0 && <CountBadge count={count} />}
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
