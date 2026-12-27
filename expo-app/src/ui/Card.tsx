import type { ReactNode } from 'react';
import { View, type ViewProps } from 'react-native';

import { Heading } from './Text';
import { elevation, inset, radius, space, themed } from './tokens';

export function Card({ style, ...props }: ViewProps) {
  const styles = useStyles();
  return <View style={[styles.card, style]} {...props} />;
}

interface SectionProps {
  /** None where the screen is already named for it. */
  title?: string | undefined;
  /** Sits at the end of the title's line, for example a small button. */
  action?: ReactNode;
  /** Its content brings cards of its own, so nothing is drawn around it. */
  bare?: boolean;
  /** Bare, and its content is words. */
  words?: boolean;
  children?: ReactNode;
}

/** A titled part of a form or page. The title stands on the page, so the card below keeps its full width. */
export function Section({ title, action, bare, words, children }: SectionProps) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      {title !== undefined && (
        <View style={styles.head}>
          <Heading level={3} style={styles.title}>
            {title}
          </Heading>
          {action}
        </View>
      )}
      {words ? <View style={[styles.body, styles.words]}>{children}</View> : bare ? children : <Card style={styles.body}>{children}</Card>}
    </View>
  );
}

const useStyles = themed((c) => ({
  card: {
    padding: inset,
    borderRadius: radius.card,
    backgroundColor: c.surface,
    ...elevation.thumb,
  },
  section: { gap: space.s, marginTop: space.xs },
  body: { gap: space.m },
  words: { paddingHorizontal: inset },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.s },
  // Only the title steps in: a button at the end of the line stays on the edge of the card below.
  title: { flexShrink: 1, paddingLeft: inset },
}));
