import { lazy, Suspense, useState } from 'react';

// The code that draws the QR code is only needed once somebody shares.
const ShareSheet = lazy(() => import('./ShareSheet').then((m) => ({ default: m.ShareSheet })));

/** What opens the sheet that shares the address of the app, and the sheet to place on the screen. */
export function useShareApp() {
  const [sharing, setSharing] = useState<boolean>();
  return {
    share: () => setSharing(true),
    sheet: sharing !== undefined && (
      <Suspense fallback={null}>
        <ShareSheet visible={sharing} onClose={() => setSharing(false)} />
      </Suspense>
    ),
  };
}
