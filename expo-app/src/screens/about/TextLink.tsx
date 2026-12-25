import { Linking, Platform, Pressable } from 'react-native';

import { Text } from '../../ui/Text';
import { TOUCH } from '../../ui/tokens';

export function TextLink({ title, url }: { title: string; url: string }) {
  // A real link in browsers, opening beside the app so the form stays on screen.
  const platform =
    Platform.OS === 'web'
      ? ({ href: url, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } } as object)
      : { onPress: () => void Linking.openURL(url) };
  return (
    <Pressable role="link" {...platform} style={{ minHeight: TOUCH, justifyContent: 'center', alignSelf: 'flex-start' }}>
      <Text tone="accent" style={{ textDecorationLine: 'underline' }}>
        {title}
      </Text>
    </Pressable>
  );
}
