import type { ReactElement } from 'react';

/** React Native for Web's way to place a browser element, which React Native's types leave out. */
declare module 'react-native' {
  export function unstable_createElement(type: string, props: Record<string, unknown>): ReactElement;
}
