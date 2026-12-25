export interface Handlers {
  /** Words that will not change any more. */
  onWords: (words: string) => void;
  /** Words still being worked out. Empty when there are none. */
  onLive: (words: string) => void;
  /** Stopped, with a sentence for the doctor when it was not asked to. */
  onStop: (trouble?: string) => void;
}

export interface Microphone {
  start: () => void;
  stop: () => void;
}

export interface Dictation {
  create: (handlers: Handlers) => Microphone;
  /** Whose service turns the sound into text. */
  service: string;
  agreed: () => boolean;
  agree: () => void;
}
