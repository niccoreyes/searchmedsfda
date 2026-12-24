import { Text } from './Text';

/** On phones the field itself carries the spoken label, so this copy is hidden from it. */
export const Label = ({ children }: { children: string; htmlFor: string }) => (
  <Text variant="caption" tone="inkFaint" numberOfLines={1} aria-hidden>
    {children}
  </Text>
);
