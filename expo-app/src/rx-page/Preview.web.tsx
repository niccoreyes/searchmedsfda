import { useMemo, useState } from 'react';
import { unstable_createElement, View } from 'react-native';

import type { Prescription } from '../prescription';
import { PAGE_HEIGHT, PAGE_WIDTH, renderDocument, renderPages } from './render';

export function Preview({ rx }: { rx: Prescription }) {
  const [width, setWidth] = useState(0);
  const html = useMemo(() => renderDocument(rx), [rx]);
  const height = PAGE_HEIGHT * useMemo(() => renderPages(rx).pages.length, [rx]);
  const scale = width / PAGE_WIDTH;
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height: height * scale, overflow: 'hidden' }}>
      {unstable_createElement('iframe', {
        title: 'Prescription page',
        srcDoc: html,
        sandbox: '',
        style: { flexShrink: 0, border: 0, width: PAGE_WIDTH, height, transform: `scale(${scale})`, transformOrigin: '0 0' },
      })}
    </View>
  );
}
