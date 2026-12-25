import type { Transcript } from './transcript';

export interface Handlers {
  /** What is heard goes in here. */
  transcript: Transcript;
  /** Something was heard. */
  onHeard: () => void;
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
