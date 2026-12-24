import type { ReactNode } from 'react';
import { View, type ViewProps } from 'react-native';

import { Heading } from './Text';
import { elevation, radius, space, themed } from './tokens';

export function Card({ style, ...props }: ViewProps) {
  const styles = useStyles();
  return <View style={[styles.card, style]} {...props} />;
}

interface SectionProps {
  title: string;
  /** Sits at the end of the title's line, for example a small button. */
  action?: ReactNode;
  children?: ReactNode;
}

/** A titled card: one part of a form or page. */
export function Section({ title, action, children }: SectionProps) {
  const styles = useStyles();
  return (
    <Card style={styles.section}>
      <View style={styles.head}>
        <Heading level={3} style={styles.title}>
          {title}
        </Heading>
        {action}
      </View>
      {children}
    </Card>
  );
}

const useStyles = themed((c) => ({
  card: {
    padding: space.l,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.surface,
    ...elevation.card,
  },
  section: { gap: space.m },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space.s },
  title: { flexShrink: 1 },
}));
