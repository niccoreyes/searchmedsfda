import { useEffect, useState, type ReactNode } from 'react';
import { Platform, View } from 'react-native';

import type { InkPoint, Signature } from '../prescription';
import { SignatureView } from '../signature/SignatureView';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import type { IconName } from '../ui/icons';
import { Sheet } from '../ui/Sheet';
import { announce } from '../ui/Snackbar';
import { Heading, Text } from '../ui/Text';
import { radius, space, themed, useColors } from '../ui/tokens';
import { closeTour } from './tour';

interface Step {
  title: string;
  text: string;
  /** Looks like the real thing, with made-up data. The words say the same, so screen readers skip it. */
  picture: ReactNode;
}

/** Loops as of a pen that writes on to the right. */
const loops = (from: number, to: number, y: number, tall: number, wide: number, turns: number): InkPoint[] =>
  Array.from({ length: 90 }, (_, i) => {
    const at = i / 89;
    const turn = at * Math.PI * 2 * turns;
    const height = tall * (1 - at * 0.55) * (0.75 + 0.25 * Math.cos(turn / 2.7));
    return [from + (to - from) * at + Math.sin(turn) * wide, y - at * 8 + Math.cos(turn) * height, i * 9];
  });
/** Nobody's signature. */
const MADE_UP = {
  kind: 'strokes', width: 300, height: 120,
  strokes: [
    [[62, 92, 0], [66, 62, 20], [74, 30, 40], [84, 18, 60], [92, 26, 80], [90, 46, 100], [78, 60, 120], [72, 62, 140]],
    loops(98, 226, 66, 20, 9, 5.5),
    [[70, 102, 0], [130, 95, 30], [190, 93, 60], [246, 86, 90]],
  ],
} satisfies Signature;

export const STEPS: Step[] = [
  {
    title: 'Find a medicine',
    text: 'Under Medicines, type part of a generic or brand name. “amlo exfo” finds amlodipine sold as Exforge. Tap Add to Rx to put it on the prescription.',
    picture: (
      <>
        <Line icon="search" text="amlo exfo" />
        <Card title="Amlodipine + Valsartan" note="Exforge · Tablet" button="Add to Rx" icon="plus" />
      </>
    ),
  },
  {
    title: 'Write the directions your way',
    text: 'Type shorthand such as “1 tab bid pc”. A chip offers the full words for the patient. Tap it to use them, or leave what you typed. Read the directions before you sign.',
    picture: (
      <>
        <Line label="Sig" text="1 tab bid pc" />
        <Offer text="1 tablet twice a day after meals" />
      </>
    ),
  },
  {
    title: 'Sign once',
    text: 'Tap Sign and write with your finger, or upload a photo of your signature. The app remembers it for the next prescription.',
    picture: <SignatureView signature={MADE_UP} />,
  },
  {
    title: 'Keep patients behind a lock',
    text: 'Save keeps the patient on this device, encrypted. The first time, you choose what opens them: your face, your fingerprint or a passphrase. Nobody can open them for you, so keep a second way in.',
    picture: (
      <>
        <Card title="Rosa Villar (made up)" note="1 medicine" icon="lock-closed" />
        <Card title="Pedro Ramos (made up)" note="2 medicines and 1 lab test" icon="lock-closed" />
      </>
    ),
  },
  {
    title: 'Make a backup',
    text: 'Open Saved, then Backup in the menu at the top. You get one encrypted file and choose where it goes. Only its passphrase opens it. Without a backup, a lost device means lost patients.',
    picture: <Card title="Backup" note="One encrypted file" button="Make backup" icon="save" />,
  },
];

/** Five short steps. Each can be left, and About opens them again. `last` is one more line at the end. */
export function TourSheet({ last }: { last?: string }) {
  const styles = useStyles();
  const [at, setAt] = useState(0);
  const step = STEPS[at]!;
  const end = at === STEPS.length - 1;
  const where = `Step ${at + 1} of ${STEPS.length}`;
  useEffect(() => {
    // Elsewhere the words themselves are a live region, inside the tour because the rest is out of reach.
    if (at && Platform.OS === 'ios') announce(`${where}. ${step.title}`);
  }, [at, where, step]);
  const footer = (
    <View style={styles.footer}>
      <Button size="large" title={at ? 'Back' : 'Skip'} label={at ? 'Back' : 'Skip the tour'} onPress={() => (at ? setAt(at - 1) : closeTour())} style={styles.button} />
      <Button size="large" kind="primary" title={end ? 'Start' : 'Next'} onPress={() => (end ? closeTour() : setAt(at + 1))} style={styles.button} />
    </View>
  );
  return (
    <Sheet visible title="A short tour" icon="logo" part={at} onClose={closeTour} footer={footer}>
      <View role="status" aria-live="polite" style={styles.head}>
        <Text variant="small" tone="inkMuted">{where}</Text>
        <Heading>{step.title}</Heading>
      </View>
      <View aria-hidden style={styles.picture}>{step.picture}</View>
      <Text>{step.text}</Text>
      {end && last && <Text tone="inkMuted">{last}</Text>}
    </Sheet>
  );
}

function Line({ icon, label, text }: { icon?: IconName; label?: string; text: string }) {
  const styles = useStyles();
  const c = useColors();
  return (
    <View style={styles.line}>
      {icon && <Icon name={icon} size={18} color={c.inkFaint} />}
      <View style={styles.words}>
        {label && <Text variant="small" tone="inkMuted">{label}</Text>}
        <Text>{text}</Text>
      </View>
    </View>
  );
}

function Offer({ text }: { text: string }) {
  const styles = useStyles();
  const c = useColors();
  return (
    <View style={styles.offer}>
      <Icon name="check" size={15} color={c.accent} />
      <Text variant="label" tone="accent" style={styles.words}>{text}</Text>
    </View>
  );
}

function Card({ title, note, button, icon }: { title: string; note: string; button?: string; icon: IconName }) {
  const styles = useStyles();
  const c = useColors();
  return (
    <View style={styles.line}>
      <View style={styles.words}>
        <Text variant="strong">{title}</Text>
        <Text variant="small" tone="inkMuted">{note}</Text>
      </View>
      {button ? (
        <View style={styles.fake}>
          <Icon name={icon} size={15} color={c.onPrimary} />
          <Text variant="smallButton" tone="onPrimary">{button}</Text>
        </View>
      ) : (
        <Icon name={icon} size={18} color={c.accent} />
      )}
    </View>
  );
}

const useStyles = themed((c) => ({
  footer: { flexDirection: 'row', gap: space.s },
  button: { flex: 1 },
  head: { gap: space.s },
  picture: { gap: space.s, padding: space.m, borderRadius: radius.card, backgroundColor: c.sunken, pointerEvents: 'none' },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s, paddingHorizontal: space.m, paddingVertical: space.s, borderRadius: radius.control, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface },
  words: { flexGrow: 1, flexShrink: 1 },
  offer: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: c.accentLine, backgroundColor: c.accentSoft },
  fake: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.m, paddingVertical: 6, borderRadius: radius.control, backgroundColor: c.primary },
}));
