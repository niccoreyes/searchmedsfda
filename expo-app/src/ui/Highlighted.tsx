import { Text } from 'react-native';

import { highlightParts } from './highlight';
import { themed } from './tokens';

/** Goes inside a `Text`, and marks every word of `query` found in `text`. */
export function Highlighted({ text, query }: { text: string; query: string }) {
  const styles = useStyles();
  return highlightParts(text, query).map((part, i) =>
    part.match ? (
      <Text key={i} style={styles.match}>
        {part.text}
      </Text>
    ) : (
      part.text
    ),
  );
}

const useStyles = themed((c) => ({
  match: { color: c.info, fontWeight: '700' },
}));
