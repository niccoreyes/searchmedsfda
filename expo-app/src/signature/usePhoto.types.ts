import type { ReactNode } from 'react';

export interface PhotoReader {
  /** Lets the person choose a picture. Gives nothing when they change their mind. */
  choose: () => Promise<string | undefined>;
  /** The ink in the picture as a PNG data address, or null when it has none. */
  findInk: (source: string) => Promise<string | null>;
  /** Must be somewhere on the screen. */
  host: ReactNode;
}
