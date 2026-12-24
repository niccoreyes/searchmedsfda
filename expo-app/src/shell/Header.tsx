import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDrugList } from '../drugs/list';
import { ShareSheet } from '../screens/about/ShareSheet';
import { Icon } from '../ui/Icon';
import { Heading, Text } from '../ui/Text';
import { elevation, radius, space, themed, TOUCH, useColors } from '../ui/tokens';

export function Header() {
  const styles = useStyles();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [sharing, setSharing] = useState(false);
  return (
    <View role="banner" style={[styles.header, { paddingTop: insets.top, paddingLeft: insets.left + space.l, paddingRight: insets.right + space.l }]}>
      <View style={styles.row}>
        <Icon name="logo" size={28} color={c.onHeader} />
        <Heading level={1} tone="onHeader" maxFontSizeMultiplier={1.3} style={styles.name}>
          Rx Builder
        </Heading>
        <ListStatus />
        <Pressable role="button" aria-label="Share this app" onPress={() => setSharing(true)} style={styles.target}>
          <View style={styles.share}>
            <Icon name="share" size={16} color={c.onHeader} />
            <Text variant="label" tone="onHeader">
              Share
            </Text>
          </View>
        </Pressable>
      </View>
      <ShareSheet visible={sharing} onClose={() => setSharing(false)} />
    </View>
  );
}

/** FHIR when the terminology server answered in this session, Offline when it did not. */
function ListStatus() {
  const styles = useStyles();
  const { info, refresh, failed } = useDrugList();
  const file = info?.source === 'file';
  const online = refresh === 'current' || refresh === 'updated';
  const [text, meaning] = file
    ? ['CSV', 'The drug list is a file you loaded']
    : online
    ? ['FHIR', 'The drug list was checked with the FHIR server']
    : refresh === 'failed' || failed
      ? ['Offline', 'The FHIR server could not be reached']
      : ['Checking', 'The drug list has not been checked yet'];
  return (
    <View role="img" aria-label={`${text}. ${meaning}.`} style={[styles.pill, online && !file && styles.online]}>
      <Text variant="caption" style={online && !file ? styles.onlineText : styles.pillText}>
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
  row: { minHeight: 60, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', gap: space.s },
  name: { flexGrow: 1, flexShrink: 1 },
  target: { minHeight: TOUCH, justifyContent: 'center' },
  share: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs + 2,
    paddingHorizontal: space.m,
    borderRadius: radius.full,
    backgroundColor: c.headerButton,
  },
  pill: { paddingHorizontal: space.m, paddingVertical: space.xs, borderRadius: radius.full, backgroundColor: c.headerButton },
  pillText: { color: c.onHeader },
  online: { backgroundColor: c.online },
  onlineText: { color: c.onOnline },
}));
