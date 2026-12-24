import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { WebView } from 'react-native-webview';

import type { PhoneFont, PhoneRequest } from './phone';
import { PHONE_SCRIPT } from './phone.generated';

export type Ask = <T>(request: PhoneRequest) => Promise<T>;

interface PhonePageProps {
  fonts?: PhoneFont[];
  /** Called each time the web view can take requests, also after the phone restarted it. */
  onReady: (ask: Ask) => void;
}

const POLICY = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:";

/** A web view that runs `phone.ts` and reaches nothing outside itself. */
export function PhonePage({ fonts, onReady }: PhonePageProps) {
  const view = useRef<ComponentRef<typeof WebView>>(null);
  const waiting = useRef(new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>());
  const nextId = useRef(0);
  const [attempt, setAttempt] = useState(0);

  const html = useMemo(
    () => `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}">
<meta name="viewport" content="width=device-width"><style>html,body{margin:0;background:#fff}</style></head><body>
<script>window.rxFonts=${JSON.stringify(fonts ?? [])};${PHONE_SCRIPT}</script></body></html>`,
    [fonts],
  );

  const stop = useCallback(() => {
    for (const call of waiting.current.values()) call.reject(new Error('The phone stopped the page. Please try again.'));
    waiting.current.clear();
  }, []);
  useEffect(() => stop, [stop]);
  const restart = () => {
    stop();
    setAttempt((n) => n + 1);
  };

  const ask: Ask = useCallback(
    <T,>(request: PhoneRequest) =>
      new Promise<T>((resolve, reject) => {
        const id = nextId.current++;
        waiting.current.set(id, { resolve: resolve as (value: unknown) => void, reject });
        view.current?.injectJavaScript(`rxAsk(${id},${JSON.stringify(request)});true`);
      }),
    [],
  );

  return (
    <WebView
      key={attempt}
      ref={view}
      originWhitelist={['about:blank']}
      source={{ html }}
      scrollEnabled={false}
      textZoom={100}
      onContentProcessDidTerminate={restart}
      onRenderProcessGone={restart}
      onMessage={({ nativeEvent }) => {
        const { ready, id, value, error } = JSON.parse(nativeEvent.data);
        if (ready) return onReady(ask);
        const call = waiting.current.get(id);
        waiting.current.delete(id);
        if (error === undefined) call?.resolve(value);
        else call?.reject(new Error(error));
      }}
    />
  );
}
