import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';

import { setBarHeight } from './Snackbar';
import { space, themed } from './tokens';

/** The buttons that stay at the bottom of a screen. Messages appear above it. */
export function ActionBar({ children }: { children: ReactNode }) {
  const styles = useStyles();
  useEffect(() => () => setBarHeight(0), []);
  return (
    <View style={styles.bar} onLayout={(event) => setBarHeight(event.nativeEvent.layout.height)}>
      {children}
    </View>
  );
}

const useStyles = themed((c) => ({
  bar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space.s,
    paddingHorizontal: space.l,
    paddingVertical: space.s,
    borderTopWidth: 1,
    borderColor: c.line,
    backgroundColor: c.surface,
  },
}));
