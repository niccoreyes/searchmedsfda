import type { ReactNode } from 'react';
import { View, type ViewProps } from 'react-native';

import { Heading } from './Text';
import { radius, space, themed } from './tokens';

export function Card({ style, ...props }: ViewProps) {
  const styles = useStyles();
  return <View style={[styles.card, style]} {...props} />;
}

interface SectionProps {
  title: string;
  /** Sits at the end of the title's line, for example a small button. */
  action?: ReactNode;
  /** Its content brings cards of its own, so nothing is drawn around it. */
  bare?: boolean;
  children?: ReactNode;
}

/** A titled part of a form or page. The title stands on the page, so the card below keeps its full width. */
export function Section({ title, action, bare, children }: SectionProps) {
  const styles = useStyles();
  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <Heading level={3} style={styles.title}>
          {title}
        </Heading>
        {action}
      </View>
      {bare ? children : <Card style={styles.body}>{children}</Card>}
    </View>
  );
}

const useStyles = themed((c) => ({
  card: {
    padding: space.m + 2,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.surface,
  },
  section: { gap: space.s, marginTop: space.xs },
  body: { gap: space.m },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.s },
  title: { flexShrink: 1 },
}));
