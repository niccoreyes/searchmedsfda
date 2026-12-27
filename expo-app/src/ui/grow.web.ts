import { useLayoutEffect, type ComponentRef, type RefObject } from 'react';
import { useWindowDimensions, type TextInput } from 'react-native';

/** Gives a field the height of its text, up to the `maxHeight` of its style. */
export function useGrow(field: RefObject<ComponentRef<typeof TextInput> | null>, on: boolean, text: string | undefined): { height?: number; measure: null } {
  const { width } = useWindowDimensions();
  useLayoutEffect(() => {
    const element = field.current as unknown as HTMLTextAreaElement | null;
    if (!on || !element) return;
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight + element.offsetHeight - element.clientHeight}px`;
  }, [field, on, text, width]);
  return { measure: null };
}
