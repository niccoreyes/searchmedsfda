import { useMemo } from 'react';

import type { Install } from './install.types';
import { observable } from './observable';

/** Chrome's and Edge's offer to install. Not in the other browsers. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

const state = observable<{ offer?: InstallPromptEvent | undefined; installed: boolean }>({
  installed: matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true,
});

// Listens from the start: the browser offers once, often before anyone opens the sheet.
addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  state.set({ ...state.get(), offer: event as InstallPromptEvent });
});
addEventListener('appinstalled', () => state.set({ installed: true }));

function steps(agent: string): string[] {
  // iPads present themselves as Macs; only they have a touch screen.
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) {
    return [
      'Tap the Share button, a square with an arrow pointing up. It may be inside the ••• menu.',
      'Scroll down and tap Add to Home Screen.',
      'Tap Add.',
    ];
  }
  if (/Macintosh/.test(agent) && /Safari/.test(agent) && !/Chrome|Chromium|Edg/.test(agent)) {
    return ['In Safari’s menu bar, choose File, then Add to Dock.'];
  }
  return ['Open the browser’s menu and choose Install or Add to Home screen, if it is there.'];
}

function prompt(offer: InstallPromptEvent) {
  // Each offer can be used once.
  state.set({ ...state.get(), offer: undefined });
  offer.prompt().catch((error) => console.warn('The app was not installed.', error));
}

/** Nothing once the app is installed. */
export function useInstall(): Install | undefined {
  const { offer, installed } = state.use((value) => value);
  return useMemo(() => {
    if (installed) return undefined;
    return offer ? { prompt: () => prompt(offer) } : { steps: steps(navigator.userAgent) };
  }, [offer, installed]);
}
