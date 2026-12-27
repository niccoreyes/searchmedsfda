import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { loadPhoneFonts } from './phoneFonts';
import { dropPhonePage, setPhonePage } from './output';
import { PAGE } from './page';
import type { PhoneFont } from './phone';
import { PhonePage, type Ask } from './PhonePage';
import type { PreviewProps } from './Preview.types';

export function Preview({ rx, onProblem }: PreviewProps) {
  const [fonts, setFonts] = useState<PhoneFont[]>();
  const [phonePage, setPage] = useState<{ ask: Ask }>();
  const [count, setCount] = useState(1);
  const own = useRef<Ask>(undefined);

  useEffect(() => {
    loadPhoneFonts().then(setFonts, () => onProblem('The fonts of the page could not be read. Please start the app again.'));
    return () => dropPhonePage(own.current);
  }, [onProblem]);

  useEffect(() => {
    if (!phonePage) return;
    let current = true;
    phonePage.ask<number>({ type: 'show', rx }).then(
      (pages) => {
        if (!current) return;
        setCount(pages);
        onProblem();
      },
      (error: Error) => current && onProblem(error.message),
    );
    return () => void (current = false);
  }, [phonePage, rx, onProblem]);

  const ready = useCallback((ask: Ask) => {
    own.current = ask;
    setPhonePage(ask);
    // A new object each time, so that a restarted web view shows the page again.
    setPage({ ask });
  }, []);

  return (
    // Touches go to the screen behind, so that it scrolls.
    <View pointerEvents="none" style={{ aspectRatio: PAGE.width / (PAGE.height * count) }}>
      {fonts && <PhonePage fonts={fonts} onReady={ready} />}
    </View>
  );
}
