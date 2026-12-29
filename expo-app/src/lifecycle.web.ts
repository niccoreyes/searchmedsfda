import { useEffect } from 'react';

import { draftTrouble, flushDraft, refreshDate } from './form';
import { observable } from './observable';
import type { UpdateCheck } from './updates.types';
import { showSnackbar } from './ui/Snackbar';

/** Set when the app being served is no longer the one on screen. */
const ready = observable(false);
/** The latest answer, which `ready` follows once nobody is typing. */
let wanted = false;
let registration: ServiceWorkerRegistration | undefined;
let asked = false;

/** The message moves the form down, so it waits while a field is in use, and until a tap that left it has landed. */
function setReady(value: boolean) {
  wanted = value;
  const show = () => {
    if (wanted && document.activeElement?.matches('input, textarea, select')) {
      document.addEventListener('focusout', () => setTimeout(show, 1000), { once: true });
    } else ready.set(wanted);
  };
  show();
}

/** The caches of the app that was at this address before this one. */
const hasEarlierApp = async () => (await caches.keys()).some((name) => name.startsWith('rx-builder-'));

async function offer() {
  // A first install needs no reload. The worker replacing the earlier app takes over by itself.
  const waits = () => registration?.waiting?.state === 'installed' && navigator.serviceWorker.controller !== null;
  if (!waits() || (await hasEarlierApp())) return;
  // In Safari the first worker can look like a waiting one for a moment, while it takes over.
  await new Promise((resolve) => setTimeout(resolve, 500));
  if (waits()) setReady(true);
}

/** The scripts this page started with. Screens opened later add theirs, so this is read at the start. */
const scripts = Array.from(document.querySelectorAll('script[src^="/_expo/"]'), (script) => script.getAttribute('src')!);

/** Whether the page the new worker serves still runs the code on screen. */
async function servesThisPage() {
  const response = await fetch('/').catch(() => undefined);
  if (!response?.ok) return false;
  const html = await response.text();
  return scripts.every((script) => html.includes(script));
}

function register() {
  let controlled = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (asked) return location.reload();
    // The first worker claiming the page is not a change of version.
    if (!controlled) return void (controlled = true);
    // Another tab updated, or the site went back to an earlier app. Reloading is left to the reader.
    void servesThisPage().then((same) => setReady(!same));
  });
  // On a slow start the earlier app may have taken over before this page could hear of it.
  if (controlled) {
    void hasEarlierApp().then(async (there) => {
      if (there && !(await servesThisPage())) setReady(true);
    });
  }
  navigator.serviceWorker.register('/sw.js').then(
    // Browsers that refuse the worker quietly answer with nothing.
    (result: ServiceWorkerRegistration | undefined) => {
      if (!result) return;
      registration = result;
      void offer();
      result.addEventListener('updatefound', () => result.installing?.addEventListener('statechange', offer));
    },
    (error) => console.warn('Offline use is not available.', error),
  );
}

export const checkForUpdate: (() => Promise<UpdateCheck>) | undefined = async () => {
  try {
    if (!registration) return 'failed';
    await registration.update();
    const next = registration.installing;
    if (next) {
      await new Promise<void>((resolve) => next.addEventListener('statechange', () => next.state !== 'installing' && resolve()));
      if (next.state === 'redundant') return 'failed';
    }
    await offer();
    return registration.waiting || ready.get() ? 'ready' : 'current';
  } catch {
    return 'failed';
  }
};

function switchVersion() {
  // Reloading must never cost the form on screen.
  const trouble = draftTrouble.get();
  if (trouble) {
    showSnackbar({
      text:
        trouble === 'other tab'
          ? 'Choose which version of the form to keep, then reload.'
          : 'This form could not be saved. Finish it before reloading.',
    });
    return;
  }
  flushDraft();
  const waiting = registration?.waiting;
  if (waiting?.state !== 'installed') return location.reload();
  asked = true;
  waiting.postMessage('activate');
  // It may have taken over just before this tap, and then nothing more is heard of it.
  setTimeout(() => location.reload(), 3000);
}

/** Returns a function that switches to a newly downloaded app version, when there is one. */
export function useLifecycle(): (() => void) | undefined {
  const waiting = ready.use((value) => value);

  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState === 'hidden') return flushDraft();
      refreshDate();
      // An installed app can stay open for days without loading a page.
      registration?.update().catch(() => {});
    };
    document.addEventListener('visibilitychange', onChange);
    addEventListener('pagehide', flushDraft);
    addEventListener('pageshow', refreshDate);
    return () => {
      document.removeEventListener('visibilitychange', onChange);
      removeEventListener('pagehide', flushDraft);
      removeEventListener('pageshow', refreshDate);
    };
  }, []);

  useEffect(() => {
    if (!__DEV__ && 'serviceWorker' in navigator) register();
  }, []);

  return waiting ? switchVersion : undefined;
}
