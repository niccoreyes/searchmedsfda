import * as SecureStore from 'expo-secure-store';
import { ExpoSpeechRecognitionModule as Speech, type ExpoSpeechRecognitionErrorCode } from 'expo-speech-recognition';
import { AppState } from 'react-native';

import type { Dictation, Handlers, Microphone } from './microphone.types';
import type { Result } from './transcript';

const AGREED = 'rx-voice-agreed';
/** A forgotten microphone turns itself off. */
const SILENCE = 60_000;
/** So many starts without a word, and it waits for a tap. */
const UNHEARD = 2;
const RESTART = 300;
const LAST_WORDS = 2000;
/** The first one that the phone can do by itself. */
const LANGUAGES = ['en-PH', 'en-US'];

const UNABLE = 'This phone cannot turn speech into text by itself, so the microphone is not used here. Type below, or use the microphone on your keyboard.';
const TROUBLE: Partial<Record<ExpoSpeechRecognitionErrorCode, string>> = {
  'not-allowed': 'The microphone is blocked. Allow it for Rx Builder in the phone’s settings, or type below.',
  'service-not-allowed': UNABLE,
  'language-not-supported': UNABLE,
  'audio-capture': 'The microphone could not be used. Type below, or try again.',
  interrupted: 'Listening was interrupted. Tap the microphone to go on.',
  busy: 'The microphone is busy. Try again in a moment.',
};

let language = 0;

/** Speech becomes text on the phone itself. The sound is sent nowhere. */
function create({ transcript, onHeard, onStop }: Handlers): Microphone {
  let on = false;
  let quiet: ReturnType<typeof setTimeout> | undefined;
  let next: ReturnType<typeof setTimeout> | undefined;
  let listeners: { remove: () => void }[] = [];
  let running = false;
  let stopping = false;
  let heard = false;
  let unheard = 0;
  /** Phrases of this session that are done. The phone sends each one once, and then begins the next. */
  let phrases: Result[] = [];

  const finish = (trouble?: string) => {
    if (!on) return;
    on = false;
    clearTimeout(quiet);
    clearTimeout(next);
    listeners.forEach((listener) => listener.remove());
    listeners = [];
    if (running) Speech.abort();
    running = false;
    transcript.settle();
    onHeard();
    onStop(trouble);
  };
  const awake = () => {
    clearTimeout(quiet);
    quiet = setTimeout(finish, SILENCE);
  };
  const begin = () => {
    heard = false;
    phrases = [];
    transcript.begin();
    running = true;
    Speech.start({ lang: LANGUAGES[language]!, interimResults: true, continuous: true, maxAlternatives: 1, requiresOnDeviceRecognition: true, iosTaskHint: 'dictation' });
  };

  const follow = () => {
    listeners = [
      Speech.addListener('result', ({ results, isFinal }) => {
        const words = results[0]?.transcript ?? '';
        const all = [...phrases, { words, final: isFinal }];
        if (isFinal) phrases = all;
        if (!words.trim() || !transcript.hear(all)) return;
        heard = true;
        awake();
        onHeard();
      }),
      Speech.addListener('error', ({ error }) => {
        if (error === 'no-speech' || error === 'aborted' || error === 'speech-timeout') return;
        if (/not-supported|service/.test(error) && LANGUAGES[language + 1]) {
          language++;
          return;
        }
        // It ends by itself after an error.
        running = false;
        finish(TROUBLE[error] ?? 'The microphone stopped. Try again, or type below.');
      }),
      Speech.addListener('end', () => {
        running = false;
        if (stopping) return finish();
        transcript.settle();
        onHeard();
        unheard = heard ? 0 : unheard + 1;
        if (unheard < UNHEARD) next = setTimeout(begin, RESTART);
        else finish();
      }),
      AppState.addEventListener('change', (state) => {
        if (state === 'background') finish();
      }),
    ];
  };

  return {
    async start() {
      if (on) return;
      on = true;
      stopping = false;
      unheard = 0;
      follow();
      awake();
      if (!Speech.supportsOnDeviceRecognition()) return finish(UNABLE);
      try {
        const { granted } = await Speech.requestMicrophonePermissionsAsync();
        if (!on) return;
        if (!granted) return finish(TROUBLE['not-allowed']);
        begin();
      } catch {
        finish(TROUBLE['audio-capture']);
      }
    },
    stop() {
      if (!on) return;
      if (!running) return finish();
      // The last words still arrive after stopping.
      stopping = true;
      clearTimeout(quiet);
      quiet = setTimeout(finish, LAST_WORDS);
      Speech.stop();
    },
  };
}

const read = () => {
  try {
    return SecureStore.getItem(AGREED) === 'yes';
  } catch {
    return false;
  }
};

export const dictation: Dictation | undefined = {
  create,
  note: 'Your phone turns speech into text by itself, and the sound does not leave it. To check the spelling, only the medicine names are sent to a terminology server run by FHIRLab or, when that is down, by CSIRO in Australia. Say medicines and directions only, never the patient’s name.',
  agreed: read,
  agree: () => {
    // When that fails, it is asked again next time.
    SecureStore.setItemAsync(AGREED, 'yes').catch(() => {});
  },
};
