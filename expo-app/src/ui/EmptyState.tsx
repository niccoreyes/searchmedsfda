import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Icon } from './Icon';
import type { IconName } from './icons';
import { Text } from './Text';
import { space, useColors } from './tokens';

interface EmptyStateProps {
  icon: IconName;
  title: string;
  /** What to do next. */
  text?: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, text, action }: EmptyStateProps) {
  const { inkFaint } = useColors();
  return (
    <View style={{ alignItems: 'center', gap: space.s, padding: space.xl }}>
      <Icon name={icon} size={36} color={inkFaint} />
      <Text variant="strong" style={{ textAlign: 'center' }}>
        {title}
      </Text>
      {text && (
        <Text variant="small" tone="inkMuted" style={{ textAlign: 'center', maxWidth: 420 }}>
          {text}
        </Text>
      )}
      {action}
    </View>
  );
}
