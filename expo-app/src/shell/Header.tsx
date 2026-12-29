import { useEffect, useRef } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useOnline } from '../connection';
import { checkForNewerList, useDrugList } from '../drugs/list';
import { docOf, type Navigator } from '../route.types';
import { useShareApp } from '../screens/about/shareApp';
import { Icon } from '../ui/Icon';
import { Heading, Text } from '../ui/Text';
import { elevation, inset, radius, space, themed, TOUCH, useColors } from '../ui/tokens';
import { DocumentSwitch } from './DocumentSwitch';

/** On phones the two sides of a document take the place of the name. */
export function Header({ route, turn, wide }: Pick<Navigator, 'route' | 'turn'> & { wide: boolean }) {
  const styles = useStyles();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const doc = wide ? undefined : docOf(route);
  const { width } = useWindowDimensions();
  useCheckWhenBack();
  const { share, sheet } = useShareApp();
  return (
    <View role="banner" style={[styles.header, { paddingTop: insets.top, paddingLeft: insets.left + space.l, paddingRight: insets.right + space.l }]}>
      <View style={styles.row}>
        {(!doc || width >= 360) && (
          // The mark starts where the words of the screen start. Its drawing keeps 5 points clear on the left.
          <View style={{ marginLeft: inset - 5 }}>
            <Icon name="logo" size={26} color={c.onHeader} />
          </View>
        )}
        {doc ? (
          <DocumentSwitch doc={doc} route={route} turn={turn} />
        ) : (
          <>
            <Heading level={1} tone="onHeader" maxFontSizeMultiplier={1.3} style={styles.name}>
              Rx Builder
            </Heading>
            <ListStatus />
          </>
        )}
        {wide && (
          <Pressable role="button" aria-label="Share app" onPress={share} style={styles.target}>
            <View style={styles.share}>
              <Icon name="share" size={14} color={c.onHeader} />
              <Text variant="caption" tone="onHeader">
                Share app
              </Text>
            </View>
          </Pressable>
        )}
      </View>
      {sheet}
    </View>
  );
}

/** Asks for a newer list once the connection is back. */
function useCheckWhenBack() {
  const online = useOnline();
  const wasOffline = useRef(false);
  useEffect(() => {
    if (!online) wasOffline.current = true;
    else if (wasOffline.current) {
      wasOffline.current = false;
      void checkForNewerList();
    }
  }, [online]);
}

/** How the drug list stands with the one on our website, in one or two words. */
function ListStatus() {
  const styles = useStyles();
  const { info, refresh, failed } = useDrugList();
  const online = useOnline();
  const answered = online && (refresh === 'current' || refresh === 'updated');
  const [text, meaning] =
    info?.source === 'file'
      ? ['CSV', 'The drug list is a file you loaded']
      : failed
        ? ['No list', 'The drug list could not be loaded']
        : !online
          ? ['Offline', 'No connection. The drug list on this device is used']
          : answered
            ? ['Up to date', 'This is the newest drug list']
            : refresh === 'updating'
              ? ['Updating', 'A newer drug list is downloading']
              : refresh === 'failed'
                ? ['No answer', 'The website of Rx Builder did not answer. The drug list on this device is used']
                : ['Checking', 'Asking the website of Rx Builder for a newer drug list'];
  const green = answered && info?.source !== 'file';
  return (
    <View role="img" aria-label={`${text}. ${meaning}.`} style={[styles.pill, green && styles.online]}>
      <Text variant="caption" style={green ? styles.onlineText : styles.pillText}>
        {text}
      </Text>
    </View>
  );
}

const useStyles = themed((c) => ({
  header: {
    zIndex: 1,
    backgroundColor: c.headerFrom,
    backgroundImage: `linear-gradient(135deg, ${c.headerFrom}, ${c.headerTo})`,
    ...elevation.bar,
  },
  row: { minHeight: 56, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', gap: space.s },
  name: { flexGrow: 1, flexShrink: 1 },
  target: { minHeight: TOUCH, justifyContent: 'center' },
  share: {
    minHeight: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
    paddingHorizontal: space.m,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: c.headerLine,
  },
  pill: { paddingHorizontal: space.m, paddingVertical: space.xs, borderRadius: radius.full, borderWidth: 1, borderColor: c.headerLine },
  pillText: { color: c.onHeader },
  online: { backgroundColor: c.online, borderColor: c.online },
  onlineText: { color: c.onOnline },
}));
