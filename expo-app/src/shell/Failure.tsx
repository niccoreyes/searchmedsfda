import { Component, type ReactNode } from 'react';
import { Platform, View } from 'react-native';

import { Button } from '../ui/Button';
import { Text } from '../ui/Text';
import { space, useColors } from '../ui/tokens';

/** Shows a message in place of the blank screen that an error while drawing would leave. */
export class Failure extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <Message /> : this.props.children;
  }
}

function Message() {
  const c = useColors();
  return (
    <View role="alert" style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: space.l, padding: space.xl, backgroundColor: c.page }}>
      <Text style={{ textAlign: 'center' }}>
        {Platform.OS === 'web'
          ? 'Something went wrong. Your saved work is not affected.'
          : 'Something went wrong. Close Rx Builder and open it again. Your saved work is not affected.'}
      </Text>
      {Platform.OS === 'web' && <Button kind="primary" title="Reload" onPress={() => location.reload()} />}
    </View>
  );
}
