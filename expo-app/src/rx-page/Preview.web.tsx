import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { PAGE_CSS, pageSvg } from './draw';
import { loadPages } from './loadPages';
import { PAGE } from './page';
import type { PreviewProps } from './Preview.types';
import { preparePrint } from './printSheets';

export function Preview({ rx, onProblem }: PreviewProps) {
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let current = true;
    let undoPrint: (() => void) | undefined;
    loadPages(rx)
      .then((finished) => {
        if (!current) return;
        place.current!.replaceChildren(...finished.pages.map((page) => pageSvg(page, finished.ink)));
        // The browser's own Print command then prints the prescription too.
        undoPrint = preparePrint(finished);
        onProblem();
      })
      .catch((error: Error) => current && onProblem(error.message));
    return () => {
      current = false;
      undoPrint?.();
    };
  }, [rx, onProblem]);
  return (
    <View>
      <style>{PAGE_CSS}</style>
      <div ref={place} style={{ aspectRatio: `${PAGE.width} / ${PAGE.height}`, minHeight: 'min-content' }} />
    </View>
  );
}
