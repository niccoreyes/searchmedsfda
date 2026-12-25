import type { ComponentRef, RefObject } from 'react';
import type { TextInput } from 'react-native';

/** Phones let a field of several lines grow by themselves. */
export function useGrow(_field: RefObject<ComponentRef<typeof TextInput> | null>, _on: boolean, _text: string | undefined): void {}
