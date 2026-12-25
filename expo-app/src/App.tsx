import { lazy, Suspense, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, StatusBar, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLifecycle } from './lifecycle';
import { onShellPainted } from './marks';
import { useRoute } from './route';
import { parentOf, tabOf } from './route.types';
import { SearchScreen } from './screens/search/SearchScreen';
import { UnlockHost } from './screens/unlock/unlock';
import { Failure } from './shell/Failure';
import { Header } from './shell/Header';
import { Navigation } from './shell/Navigation';
import { SwipeBack } from './shell/SwipeBack';
import { openForm } from './store/keeping';
import { Banner } from './ui/Banner';
import { Button } from './ui/Button';
import { ConfirmHost } from './ui/ConfirmSheet';
import { KeyboardSpace, useKeyboardHeight } from './ui/keyboard';
import { SnackbarHost } from './ui/Snackbar';
import { Text } from './ui/Text';
import { breakpoint, elevation, radius, space, themed, TOUCH } from './ui/tokens';

const loadRx = () => import('./screens/rx/RxScreen');
const loadPage = () => import('./screens/page/PageScreen');
const loadSaved = () => import('./screens/saved/SavedScreen');
const loadAbout = () => import('./screens/about/AboutScreen');
const RxScreen = lazy(() => loadRx().then((m) => ({ default: m.RxScreen })));
const PageScreen = lazy(() => loadPage().then((m) => ({ default: m.PageScreen })));
const SavedScreen = lazy(() => loadSaved().then((m) => ({ default: m.SavedScreen })));
const AboutScreen = lazy(() => loadAbout().then((m) => ({ default: m.AboutScreen })));

export const App = () => (
  <SafeAreaProvider>
    <StatusBar barStyle="light-content" />
    <Failure>
      <KeyboardSpace>
        <Shell />
      </KeyboardSpace>
    </Failure>
  </SafeAreaProvider>
);

function Shell() {
  const [route, go] = useRoute();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const update = useLifecycle();
  const typing = useKeyboardHeight() > 0;
  const styles = useStyles();
  const expanded = width >= breakpoint.expanded;

  useLayoutEffect(onShellPainted, []);
  useEffect(() => {
    openForm().catch((error) => console.warn('The draft could not be read.', error));
    // Fetches the other screens once the first is up, so opening them does not wait.
    const timer = setTimeout(() => {
      for (const load of [loadRx, loadPage, loadSaved, loadAbout]) load().catch(() => {});
    }, 1500);
    return () => clearTimeout(timer);
  }, []);

  const back = () => go(parentOf(route) ?? 'search');
  // Wide screens show Search and the prescription together, so neither needs a tab.
  const together = expanded && (route === 'search' || route === 'rx');

  return (
    <View style={styles.app}>
      <Header about={expanded ? { chosen: route === 'about', open: () => go('about') } : undefined} />
      <View style={[styles.body, { paddingLeft: insets.left, paddingRight: insets.right }]}>
        <View role="main" style={styles.main}>
          {update && (
            <View style={styles.update}>
              <Banner text="A new version of Rx Builder is ready." action={<Button title="Reload" kind="primary" size="small" onPress={update} />} />
            </View>
          )}
          {together && Platform.OS === 'web' && <SkipToForm />}
          <View style={styles.panes}>
            {/* Search stays mounted so its text and results survive a visit to another screen. */}
            <Pane visible={route === 'search' || together}>
              <SearchScreen />
            </Pane>
            {(route === 'rx' || together) && (
              <Pane id="rx-pane" beside={together}>
                <RxScreen onPreview={() => go('page')} onSaved={() => go('saved')} />
              </Pane>
            )}
            {route === 'saved' && (
              <Pane key="saved">
                <SwipeBack onBack={back}>
                  <SavedScreen onBack={back} onOpen={() => go('rx')} />
                </SwipeBack>
              </Pane>
            )}
            {route === 'page' && (
              <Pane key="page">
                <SwipeBack onBack={back}>
                  <PageScreen onBack={back} />
                </SwipeBack>
              </Pane>
            )}
            {route === 'about' && (
              <Pane key="about">
                <AboutScreen onBack={expanded ? back : undefined} />
              </Pane>
            )}
          </View>
          <SnackbarHost />
        </View>
      </View>
      {!expanded && !typing && <Navigation shape={width >= breakpoint.medium ? 'wide-bar' : 'bar'} active={tabOf(route)} go={go} />}
      <UnlockHost />
      <ConfirmHost />
    </View>
  );
}

/** Without it, the Tab key passes every result of the search before it reaches the form. Seen only while it has the focus. */
function SkipToForm() {
  const styles = useStyles();
  const [seen, setSeen] = useState(false);
  return (
    <Pressable
      role="button"
      onFocus={() => setSeen(true)}
      onBlur={() => setSeen(false)}
      onPress={() => document.querySelector<HTMLElement>('#rx-pane input, #rx-pane button')?.focus()}
      style={[styles.skip, !seen && styles.unseen]}
    >
      <Text variant="button" tone="accent">
        Go to the prescription
      </Text>
    </Pressable>
  );
}

function Pane({ id, visible = true, beside = false, children }: { id?: string; visible?: boolean; beside?: boolean; children: ReactNode }) {
  const styles = useStyles();
  return (
    <View id={id} style={[styles.pane, beside && styles.beside, !visible && styles.hidden]}>
      <Suspense fallback={<Text tone="inkMuted" style={{ padding: space.l }}>Loading…</Text>}>{children}</Suspense>
    </View>
  );
}

const useStyles = themed((c) => ({
  app: { flex: 1, backgroundColor: c.page },
  body: { flex: 1, flexDirection: 'row' },
  main: { flex: 1, minWidth: 0 },
  update: { padding: space.m },
  skip: { position: 'absolute', top: space.s, left: space.s, zIndex: 2, minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.l, borderRadius: radius.control, backgroundColor: c.surface, ...elevation.floating },
  unseen: { opacity: 0, pointerEvents: 'none' },
  panes: { flex: 1, flexDirection: 'row' },
  pane: { flex: 1, minWidth: 0 },
  beside: { borderLeftWidth: 1, borderColor: c.line },
  hidden: { display: 'none' },
}));
