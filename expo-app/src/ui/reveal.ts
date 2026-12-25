import type { ComponentRef, RefObject } from 'react';
import type { View } from 'react-native';

import type { TextFieldRef } from './TextField';

/** Phones keep the focused field above the keyboard by themselves. */
export function useReveal(_view: RefObject<ComponentRef<typeof View> | null>, _open: boolean): void {}
export function bringUp(_field: TextFieldRef): void {}
