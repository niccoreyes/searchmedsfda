import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { PixelRatio, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { WebView } from 'react-native-webview';

import type { Prescription } from '../prescription';
import { setPageCapture } from './capture';
import { PAGE_HEIGHT, PAGE_WIDTH, renderDocument, renderPages } from './render';

/** Laid out so that one page pixel is one screen pixel; captures are then sharp and exactly this size. */
const FULL_WIDTH = PAGE_WIDTH / PixelRatio.get();
const FULL_HEIGHT = PAGE_HEIGHT / PixelRatio.get();

export function Preview({ rx }: { rx: Prescription }) {
  const page = useRef<ComponentRef<typeof View>>(null);
  const [width, setWidth] = useState(0);
  const html = useMemo(() => renderDocument(rx), [rx]);
  const count = useMemo(() => renderPages(rx).pages.length, [rx]);
  const scale = width / FULL_WIDTH;
  const size = { width: FULL_WIDTH, height: FULL_HEIGHT * count };
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Prescription page"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ height: size.height * scale, overflow: 'hidden' }}
    >
      {width > 0 && (
        <View style={[size, { transform: [{ scale }], transformOrigin: 'top left' }]}>
          <View ref={page} collapsable={false} style={[size, { backgroundColor: '#fff' }]}>
            <WebView
              originWhitelist={['about:blank']}
              source={{ html }}
              javaScriptEnabled={false}
              scrollEnabled={false}
              scalesPageToFit
              style={size}
              onLoadEnd={() => setPageCapture(() => captureRef(page, { format: 'png' }))}
            />
          </View>
        </View>
      )}
    </View>
  );
}
