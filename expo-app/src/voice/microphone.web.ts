import type { Dictation, Handlers, Microphone } from './microphone.types';

interface Recognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }> & { isFinal: boolean }> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
}
type RecognitionClass = new () => Recognition;

const Recognition = [window as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass }].map((w) => w.SpeechRecognition ?? w.webkitSpeechRecognition)[0];

const AGREED = 'rx-expo-voice';
/** A forgotten microphone turns itself off. */
const SILENCE = 60_000;
const agent = navigator.userAgent;
const isAndroid = /Android/.test(agent);
/** Phones chime at each start, and hear one phrase at a time. iPads call themselves Macs. */
const isPhone = isAndroid || /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
/** So many starts without a word, and it waits for a tap instead of starting over and over. */
const UNHEARD = isPhone ? 2 : 6;
const RESTART = 300;
/** Some browsers never say that they have stopped. */
const LAST_WORDS = 2000;

const BLOCKED = 'The microphone is blocked. Allow it for this site in the browser, or type below.';
const TROUBLE: Record<string, string> = {
  'not-allowed': BLOCKED,
  'service-not-allowed': 'Speech is turned off on this device or in this window. Type below, or use the microphone on your keyboard.',
  'audio-capture': 'No microphone was found. Type below instead.',
  network: 'The speech service could not be reached. Type below, or try again when you are online.',
  'language-not-supported': 'The speech service does not know this language here. Type below instead.',
};

/** Browsers stop by themselves after a pause, so listening starts again until the doctor stops it or says nothing more. */
function create({ transcript, onHeard, onStop }: Handlers): Microphone {
  let session: Recognition | undefined;
  let on = false;
  let quiet: ReturnType<typeof setTimeout> | undefined;
  let next: ReturnType<typeof setTimeout> | undefined;
  /** Sessions in a row in which nothing was heard. */
  let unheard = 0;
  let everHeard = false;

  const finish = (trouble?: string) => {
    if (!on) return;
    on = false;
    clearTimeout(quiet);
    clearTimeout(next);
    document.removeEventListener('visibilitychange', hidden);
    if (session) {
      session.onend = session.onresult = session.onerror = () => {};
      session.abort();
      session = undefined;
    }
    transcript.settle();
    onHeard();
    onStop(trouble);
  };
  const hidden = () => document.hidden && finish();
  const awake = () => {
    clearTimeout(quiet);
    quiet = setTimeout(finish, SILENCE);
  };

  const listen = () => {
    const recognition = new Recognition!();
    recognition.lang = 'en-PH';
    recognition.interimResults = true;
    // Chrome on Android repeats earlier words when it listens on.
    recognition.continuous = !isAndroid;
    const began = Date.now();
    let heard = false;
    transcript.begin();
    recognition.onresult = ({ results }) => {
      if (session !== recognition) return;
      // Chrome on Android calls unfinished words final too, with no confidence in them.
      const list = Array.from(results, (result) => ({ words: result[0]!.transcript, final: result.isFinal && !(isAndroid && result[0]!.confidence === 0) }));
      if (!transcript.hear(list)) return;
      heard = everHeard = true;
      awake();
      onHeard();
    };
    recognition.onerror = ({ error }) => {
      if (session === recognition && error !== 'no-speech' && error !== 'aborted') finish(TROUBLE[error] ?? `The microphone stopped (${error}). Try again, or type below.`);
    };
    recognition.onend = () => {
      if (session !== recognition) return;
      session = undefined;
      // Some browsers end without settling the last words.
      transcript.settle();
      onHeard();
      unheard = heard ? 0 : unheard + 1;
      if (unheard < UNHEARD) next = setTimeout(listen, RESTART);
      else finish(everHeard || Date.now() - began > 1000 ? undefined : 'The microphone keeps stopping here. Type below, or use the microphone on your keyboard.');
    };
    session = recognition;
    try {
      recognition.start();
    } catch {
      finish(BLOCKED);
    }
  };

  return {
    start() {
      if (on) return;
      on = true;
      unheard = 0;
      document.addEventListener('visibilitychange', hidden);
      awake();
      listen();
    },
    stop() {
      if (!on) return;
      if (!session) return finish();
      // The last words still arrive after stopping.
      session.onend = () => finish();
      clearTimeout(quiet);
      quiet = setTimeout(finish, LAST_WORDS);
      session.stop();
    },
  };
}

const service = /Edg\//.test(agent) ? 'Microsoft' : /Chrome|CriOS/.test(agent) ? 'Google' : 'Apple';

export const dictation: Dictation | undefined = Recognition && {
  create,
  note: `Your browser turns speech into text with ${service}’s speech service, so the sound goes to ${service}. Say medicines and directions only, never the patient’s name.`,
  agreed: () => {
    try {
      return localStorage.getItem(AGREED) === 'yes';
    } catch {
      return false;
    }
  },
  agree: () => {
    try {
      localStorage.setItem(AGREED, 'yes');
    } catch {
      // Asked again next time.
    }
  },
};
