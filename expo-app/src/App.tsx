import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Platform, Pressable, StatusBar, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { askAge, questionClosed, young } from './age/age';
import { AgeStop } from './age/AgeStop';
import { useLifecycle } from './lifecycle';
import { noteUse } from './inUse';
import { onShellPainted } from './marks';
import { useRoute } from './route';
import { crossing } from './crossing';
import { docOf, isAbout, parentOf, tabOf, type Doc, type Route, type Tab } from './route.types';
import { formRead } from './form';
import { RecordHost } from './screens/record/record';
import { hideComparison } from './screens/compare/compared';
import { CompareHost } from './screens/compare/CompareSheet';
import { hideDetails } from './screens/details/details';
import { DetailsHost } from './screens/details/DetailsSheet';
import { SearchScreen } from './screens/search/SearchScreen';
import { UnlockHost } from './screens/unlock/unlock';
import { Failure } from './shell/Failure';
import { Header } from './shell/Header';
import { Navigation } from './shell/Navigation';
import { Pane, useMovement } from './shell/Pane';
import { SwipeBack } from './shell/SwipeBack';
import { openForm } from './store/keeping';
import { useSupport } from './support/useSupport';
import { vaultState } from './store/vault';
import { startTour } from './tour/tour';
import { TourHost } from './tour/TourHost';
import { usedBefore } from './tour/usedBefore';
import { Banner } from './ui/Banner';
import { Button } from './ui/Button';
import { ConfirmHost } from './ui/ConfirmSheet';
import { KeyboardSpace, useKeyboardHeight } from './ui/keyboard';
import { leaveMessage, SnackbarHost } from './ui/Snackbar';
import { Text } from './ui/Text';
import { breakpoint, elevation, radius, space, themed, TOUCH } from './ui/tokens';
import { countVisit } from './visits';

const loadRx = () => import('./screens/rx/RxScreen');
const loadLabsScreen = () => import('./screens/labs/LabsScreen');
const loadTests = () => import('./screens/labs/BrowseTests');
const loadPage = () => import('./screens/page/PageScreen');
const loadSaved = () => import('./screens/saved/SavedScreen');
const loadAbout = () => import('./screens/about/AboutScreen');
const loadAboutPage = () => import('./screens/about/AboutPage');
const RxScreen = lazy(() => loadRx().then((m) => ({ default: m.RxScreen })));
// Opens with its list of tests: a list that comes while someone types redraws the field, and a letter can be lost.
// A slow connection does not hold the screen back for long.
const loadLabList = () => import('./labs/list').then(({ loadLabs }) => Promise.race([loadLabs(), new Promise((resolve) => setTimeout(resolve, 1500))]));
const LabsScreen = lazy(() => Promise.all([loadLabsScreen(), loadLabList()]).then(([m]) => ({ default: m.LabsScreen })));
const BrowseTests = lazy(() => loadTests().then((m) => ({ default: m.BrowseTests })));
const PageScreen = lazy(() => loadPage().then((m) => ({ default: m.PageScreen })));
const SavedScreen = lazy(() => loadSaved().then((m) => ({ default: m.SavedScreen })));
const AboutScreen = lazy(() => loadAbout().then((m) => ({ default: m.AboutScreen })));
const AboutPage = lazy(() => loadAboutPage().then((m) => ({ default: m.AboutPage })));

export const App = () => (
  <SafeAreaProvider>
    <StatusBar barStyle="light-content" />
    <Failure>
      <KeyboardSpace>
        <Doors />
      </KeyboardSpace>
    </Failure>
  </SafeAreaProvider>
);

function Doors() {
  // Here and not in the shell: that one can go and come back, and this must run once.
  useEffect(() => {
    // A store that never answers must not keep the forms away.
    const giveUp = setTimeout(() => formRead.set(true), 3000);
    // Before the form is brought back: afterwards there always is one.
    const before = usedBefore();
    void askAge();
    openForm()
      .catch((error) => console.warn('The draft could not be read.', error))
      // Opening the form also shows whether patients are saved, such as from a backup.
      .then(async () => {
        const known = (await before) || vaultState.get() !== 'none';
        await questionClosed();
        startTour(known);
      });
    // Fetches the other screens once the first is up, so opening them does not wait.
    const timer = setTimeout(() => {
      for (const load of [loadRx, loadLabsScreen, loadTests, loadPage, loadSaved, loadAbout, loadAboutPage]) load().catch(() => {});
    }, 1500);
    return () => {
      clearTimeout(timer);
      clearTimeout(giveUp);
    };
  }, []);
  return young.use((yes) => yes) ? <AgeStop /> : <Shell />;
}

function Shell() {
  const { route, go, turn, swap } = useRoute();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const update = useLifecycle();
  const typing = useKeyboardHeight() > 0;
  const styles = useStyles();
  const expanded = width >= breakpoint.expanded;

  useLayoutEffect(onShellPainted, []);
  useSupport(() => go('about'));
  useEffect(countVisit, []);
  // A message, and a medicine looked at, belong to the screen they came up on.
  useEffect(() => {
    leaveMessage();
    hideDetails();
    hideComparison();
  }, [route]);

  // Saved patients open from either form and go back to it.
  const form = useRef<Doc>('rx');
  /** The side of each document that was last in use. The first time that is the list. */
  const sides = useRef<Record<Doc, Route>>({ rx: 'search', labs: 'tests' });
  const doc = docOf(route);
  if (doc) {
    form.current = doc;
    sides.current[doc] = route;
  }
  const active = tabOf(route, form.current);
  // From a page or the saved patients, the tab leads back to the form.
  const targetOf = (to: Doc): Route => (expanded || (!doc && to === active) ? to : sides.current[to]);
  const targets: Record<Tab, Route> = { rx: targetOf('rx'), labs: targetOf('labs'), about: 'about' };
  // Once opened, the list of tests keeps its words, category and place like the search does.
  const testsUsed = useRef(false);
  testsUsed.current ||= doc === 'labs';
  const cross = useCallback((to: 'search' | 'tests', words: string) => {
    crossing.set({ to, words });
    go(to);
  }, [go]);
  const toTests = useCallback((words: string) => cross('tests', words), [cross]);
  const toMedicines = useCallback((words: string) => cross('search', words), [cross]);
  const back = () => go(parentOf(route, form.current) ?? 'search');
  // Wide screens show each form beside the list it is filled from.
  const together = expanded && (route === 'search' || route === 'rx');
  const labsTogether = expanded && (route === 'labs' || route === 'tests');
  const read = formRead.use((yes) => yes);
  const movement = useMovement(route);
  // Wide screens only bring the new screen in: two that stand side by side cannot also lie on top of each other.
  const from = expanded ? undefined : movement.from;
  /** On show, or still on its way out. */
  const shows = (screen: Route) => route === screen || from === screen;
  /** Where a screen is in the movement from one to the next. */
  const at = (screen: Route) => ({
    movement: expanded ? { ...movement, from, move: 'fade' as const } : movement,
    // Two screens side by side are laid out at once: one of them alone must not move over the other.
    part: together || labsTogether ? undefined : screen === route ? ('in' as const) : screen === from ? ('out' as const) : undefined,
  });

  return (
    <View style={styles.app} {...(Platform.OS !== 'web' && { onTouchStart: noteUse })}>
      <Header route={route} turn={turn} wide={expanded} />
      <View style={[styles.body, { paddingLeft: insets.left, paddingRight: insets.right }]}>
        {expanded && <Navigation shape="rail" {...{ active, route, targets, go }} />}
        <View role="main" style={styles.main}>
          {update && (
            <View style={styles.update}>
              <Banner text="A new version of Rx Builder is ready." action={<Button title="Reload" kind="primary" size="small" onPress={update} />} />
            </View>
          )}
          {(together || labsTogether) && Platform.OS === 'web' && <SkipToForm />}
          <View style={styles.panes}>
            {/* Search stays mounted so its text and results survive a visit to another screen. */}
            <Pane visible={shows('search') || together} {...at('search')}>
              <SearchScreen onTests={toTests} onForm={() => !expanded && turn('rx')} />
            </Pane>
            {(shows('rx') || together) && (
              <Pane key="rx" id={route === 'rx' || together ? 'form-pane' : undefined} beside={together} {...at('rx')}>
                {read && <RxScreen alone={!together} onPreview={() => go('page')} onSaved={() => go('saved')} />}
              </Pane>
            )}
            {testsUsed.current && (
              <Pane key="tests" visible={shows('tests') || labsTogether} {...at('tests')}>
                <BrowseTests onMedicines={toMedicines} />
              </Pane>
            )}
            {(shows('labs') || labsTogether) && (
              <Pane key="labs" id={route === 'labs' || labsTogether ? 'form-pane' : undefined} beside={labsTogether} {...at('labs')}>
                {read && <LabsScreen alone={!labsTogether} onPreview={() => go('lab-page')} onSaved={() => go('saved')} />}
              </Pane>
            )}
            {shows('saved') && (
              <Pane key="saved" {...at('saved')}>
                <SwipeBack onBack={back} shown={route === 'saved'}>
                  <SavedScreen onBack={back} onOpen={go} />
                </SwipeBack>
              </Pane>
            )}
            {(['page', 'lab-page'] as const).filter(shows).map((screen) => (
              <Pane key={screen} {...at(screen)}>
                <SwipeBack onBack={back} shown={route === screen}>
                  {read && <PageScreen kind={screen === 'page' ? 'rx' : 'labs'} onBack={back} onKind={(kind) => swap(kind === 'rx' ? 'page' : 'lab-page')} />}
                </SwipeBack>
              </Pane>
            ))}
            {/* The menu stays, hidden, behind the screens its rows open, so its place is kept. */}
            {(shows('about') || isAbout(route)) && (
              <Pane key="about" visible={shows('about')} {...at('about')}>
                <AboutScreen go={go} />
              </Pane>
            )}
            {[route, from].map(
              (screen) =>
                screen &&
                screen !== 'about' &&
                isAbout(screen) && (
                  <Pane key={screen} {...at(screen)}>
                    <SwipeBack onBack={back} shown={route === screen}>
                      <AboutPage route={screen} onBack={back} />
                    </SwipeBack>
                  </Pane>
                ),
            )}
          </View>
          <SnackbarHost />
        </View>
      </View>
      {!expanded && !typing && <Navigation shape={width >= breakpoint.medium ? 'wide-bar' : 'bar'} {...{ active, route, targets, go }} hideCount={doc !== undefined} />}
      <TourHost />
      <CompareHost />
      <DetailsHost />
      <UnlockHost />
      <RecordHost />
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
      onPress={() => document.querySelector<HTMLElement>('#form-pane input, #form-pane button')?.focus()}
      style={[styles.skip, !seen && styles.unseen]}
    >
      <Text variant="button" tone="accent">
        Go to the form
      </Text>
    </Pressable>
  );
}

const useStyles = themed((c) => ({
  app: { flex: 1, backgroundColor: c.page },
  body: { flex: 1, flexDirection: 'row' },
  main: { flex: 1, minWidth: 0 },
  update: { padding: space.m },
  skip: { position: 'absolute', top: space.s, left: space.s, zIndex: 2, minHeight: TOUCH, justifyContent: 'center', paddingHorizontal: space.l, borderRadius: radius.control, backgroundColor: c.surface, ...elevation.floating },
  unseen: { opacity: 0, pointerEvents: 'none' },
  panes: { flex: 1, flexDirection: 'row', overflow: 'hidden' },
}));
