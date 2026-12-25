import type { Dictation, Handlers, Microphone } from './microphone.types';

interface Recognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void;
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

const BLOCKED = 'The microphone is blocked. Allow it for this site in the browser, or type below.';
const TROUBLE: Record<string, string> = {
  'not-allowed': BLOCKED,
  'service-not-allowed': 'Speech is turned off on this device or in this window. Type below, or use the microphone on your keyboard.',
  'audio-capture': 'No microphone was found. Type below instead.',
  network: 'The speech service could not be reached. Type below, or try again when you are online.',
  'language-not-supported': 'The speech service does not know this language here. Type below instead.',
};

/** Browsers stop by themselves after a pause, so listening starts again until the doctor stops it. */
function create({ onWords, onLive, onStop }: Handlers): Microphone {
  let session: Recognition | undefined;
  let quiet: ReturnType<typeof setTimeout> | undefined;
  /** Sessions in a row that ended at once with nothing heard. */
  let idle = 0;

  const finish = (trouble?: string) => {
    if (!session) return;
    const last = session;
    session = undefined;
    clearTimeout(quiet);
    document.removeEventListener('visibilitychange', hidden);
    last.onend = last.onresult = last.onerror = () => {};
    last.abort();
    onLive('');
    onStop(trouble);
  };
  const hidden = () => document.hidden && finish();
  const awake = () => {
    clearTimeout(quiet);
    quiet = setTimeout(() => finish('Stopped listening after a minute of silence.'), SILENCE);
  };

  const listen = () => {
    const recognition = new Recognition!();
    recognition.lang = 'en-PH';
    recognition.interimResults = true;
    // Chrome on Android repeats earlier words when it listens on.
    recognition.continuous = !isAndroid;
    const began = Date.now();
    let given = 0;
    let live = '';
    recognition.onresult = ({ results }) => {
      idle = 0;
      awake();
      live = '';
      for (let i = given; i < results.length; i++) {
        const words = results[i]![0]!.transcript.trim();
        if (!results[i]!.isFinal) live += ` ${words}`;
        else if (i === given) {
          given++;
          if (words) onWords(words);
        }
      }
      live = live.trim();
      onLive(live);
    };
    recognition.onerror = ({ error }) => {
      if (error !== 'no-speech' && error !== 'aborted') finish(TROUBLE[error] ?? `The microphone stopped (${error}). Try again, or type below.`);
    };
    recognition.onend = () => {
      // Some browsers end without settling the last words.
      if (live) onWords(live);
      onLive('');
      if (Date.now() - began < 1000 && !live && !given && ++idle > 3) finish('The microphone keeps stopping here. Type below, or use the microphone on your keyboard.');
      else if (session === recognition) listen();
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
      if (session) return;
      idle = 0;
      document.addEventListener('visibilitychange', hidden);
      awake();
      listen();
    },
    stop() {
      if (!session) return;
      const last = session;
      // The last words still arrive after stopping.
      last.onend = ((end) => () => {
        const wait = session === last;
        session = undefined;
        if (wait) end();
      })(() => {
        clearTimeout(quiet);
        document.removeEventListener('visibilitychange', hidden);
        onLive('');
        onStop();
      });
      last.stop();
    },
  };
}

export const dictation: Dictation | undefined = Recognition && {
  create,
  service: /Edg\//.test(agent) ? 'Microsoft' : /Chrome|CriOS/.test(agent) ? 'Google' : 'Apple',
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
