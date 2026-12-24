import { lazy, Suspense, useEffect, useLayoutEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { restoreDraft, useForm } from './form';
import { useLifecycle } from './lifecycle';
import { onShellPainted } from './marks';
import { useRoute, type Route } from './route';
import { SearchScreen } from './screens/SearchScreen';
import { Button } from './ui/Button';
import { KeyboardSpace, useKeyboardShown } from './ui/keyboard';
import { colors, text } from './ui/theme';

const loadPrescription = () => import('./screens/PrescriptionScreen');
const loadPage = () => import('./screens/PageScreen');
const loadSaved = () => import('./screens/SavedScreen');
const PrescriptionScreen = lazy(() => loadPrescription().then((m) => ({ default: m.PrescriptionScreen })));
const PageScreen = lazy(() => loadPage().then((m) => ({ default: m.PageScreen })));
const SavedScreen = lazy(() => loadSaved().then((m) => ({ default: m.SavedScreen })));

/** From this width the search and the form sit side by side. */
const WIDE = 960;

export function App() {
  const [route, go] = useRoute();
  const wide = useWindowDimensions().width >= WIDE;
  const update = useLifecycle();
  const typing = useKeyboardShown();

  useLayoutEffect(onShellPainted, []);
  useEffect(() => {
    restoreDraft().catch((error) => console.warn('The draft could not be read.', error));
    // Fetches the other screens once the first is up, so opening them does not wait.
    const timer = setTimeout(() => {
      for (const load of [loadPrescription, loadPage, loadSaved]) load().catch(() => {});
    }, 1500);
    return () => clearTimeout(timer);
  }, []);

  const showSearch = route === 'search' || (wide && route === 'rx');
  const showForm = route === 'rx' || (wide && route !== 'page');

  return (
    <SafeAreaProvider>
      <KeyboardSpace>
        <SafeAreaView style={styles.app}>
          <View role="banner" style={styles.header}>
            <Text role="heading" aria-level={1} style={styles.name}>
              Rx Builder
            </Text>
            {update && <Button title="Update ready: reload" onPress={update} />}
          </View>
          <View role="main" style={styles.main}>
            {/* Search stays mounted so its text and results survive a visit to another screen. */}
            <Pane visible={showSearch} wide={wide}>
              <SearchScreen />
            </Pane>
            {route === 'saved' && (
              <Pane visible wide={wide}>
                <SavedScreen onOpen={() => go('rx')} />
              </Pane>
            )}
            {showForm && (
              <Pane visible wide={wide}>
                <PrescriptionScreen onPreview={() => go('page')} />
              </Pane>
            )}
            {route === 'page' && (
              <Pane visible wide={wide}>
                <PageScreen onBack={() => go('rx')} />
              </Pane>
            )}
          </View>
          {!typing && <Tabs route={route} go={go} wide={wide} />}
        </SafeAreaView>
      </KeyboardSpace>
    </SafeAreaProvider>
  );
}

function Pane({ visible, wide, children }: { visible: boolean; wide: boolean; children: ReactNode }) {
  return (
    <View style={[styles.pane, wide && styles.widePane, !visible && styles.hidden]}>
      <Suspense fallback={<Text style={[text.small, styles.loading]}>Loading…</Text>}>{children}</Suspense>
    </View>
  );
}

function Tabs({ route, go, wide }: { route: Route; go: (route: Route) => void; wide: boolean }) {
  const count = useForm((rx) => rx.items.length);
  const tabs: [Route, string][] = [
    ['search', 'Search'],
    ...(wide ? [] : [['rx', count ? `Prescription (${count})` : 'Prescription'] as [Route, string]]),
    ['saved', 'Saved'],
  ];
  const active = route === 'page' || (wide && route === 'rx') ? (wide ? 'search' : 'rx') : route;
  return (
    <View role="navigation" accessibilityLabel="Screens" style={styles.tabs}>
      {tabs.map(([target, title]) => (
        <Pressable
          key={target}
          role="button"
          aria-current={active === target ? 'page' : undefined}
          accessibilityState={{ selected: active === target }}
          onPress={() => go(target)}
          style={[styles.tab, active === target && styles.activeTab]}
        >
          <Text style={[text.strong, active === target && styles.activeTitle]}>{title}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.teal },
  header: { minHeight: 52, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  name: { fontSize: 20, fontWeight: '700', color: '#fff' },
  main: { flex: 1, flexDirection: 'row', backgroundColor: colors.page },
  pane: { flex: 1, minWidth: 0 },
  widePane: { borderRightWidth: 1, borderColor: colors.line },
  hidden: { display: 'none' },
  loading: { padding: 16 },
  tabs: { flexDirection: 'row', backgroundColor: colors.card, borderTopWidth: 1, borderColor: colors.line },
  tab: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', borderTopWidth: 3, borderColor: 'transparent' },
  activeTab: { borderColor: colors.teal },
  activeTitle: { color: colors.tealDark },
});
