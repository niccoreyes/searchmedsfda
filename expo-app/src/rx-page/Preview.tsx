import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { PixelRatio, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { WebView } from 'react-native-webview';

import type { Prescription } from '../prescription';
import { setPageCapture } from './capture';
import { PAGE_HEIGHT, PAGE_WIDTH, renderDocument, renderPages } from './render';

export function Preview({ rx }: { rx: Prescription }) {
  const frame = useRef<ComponentRef<typeof View>>(null);
  const [width, setWidth] = useState(0);
  const html = useMemo(() => renderDocument(rx), [rx]);
  const pages = useMemo(() => renderPages(rx).pages.length, [rx]);
  const height = (width * PAGE_HEIGHT * pages) / PAGE_WIDTH;
  return (
    <View
      ref={frame}
      collapsable={false}
      accessible
      accessibilityRole="image"
      accessibilityLabel="Prescription page"
      onLayout={(e) => setWidth(Math.floor(e.nativeEvent.layout.width))}
      style={{ height, overflow: 'hidden', backgroundColor: '#fff' }}
    >
      {width > 0 && (
        <WebView
          originWhitelist={['about:blank']}
          source={{ html }}
          javaScriptEnabled={false}
          scrollEnabled={false}
          scalesPageToFit
          style={{ width, height }}
          onLoadEnd={() =>
            setPageCapture(() =>
              // Sizes are in points, so divide to get an exact 1545-pixel-wide picture.
              captureRef(frame, {
                format: 'png',
                width: PAGE_WIDTH / PixelRatio.get(),
                height: (PAGE_HEIGHT * pages) / PixelRatio.get(),
              }),
            )
          }
        />
      )}
    </View>
  );
}
