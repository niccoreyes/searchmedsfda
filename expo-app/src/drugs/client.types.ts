import type { SearchResult } from './engine';
import type { GamotPack } from '../market/pack';
import type { Priced } from '../market/pricePack';
import type { HeardSpeech, Picks } from '../voice/ear';
import type { SearchOptions } from './query';

export interface DrugListInfo {
  version: string;
  /** Drugs that can be found, so without expired registrations. */
  count: number;
  /** Where the list in use came from. */
  source: 'shipped' | 'server' | 'file';
  /** Name of the loaded file. */
  name?: string;
  /** Set when a loaded file could no longer be read and the shipped list took its place. */
  lostFile?: string;
}

export type RefreshState = 'idle' | 'checking' | 'updating' | 'current' | 'updated' | 'failed';

export interface DrugClient {
  /** Loads the newest list on this device. Rejects only when none can be read. */
  ready(): Promise<DrugListInfo>;
  search(query: string, options?: Partial<SearchOptions>): Promise<SearchResult>;
  /** Finds the medicines in running speech, see `voice/ear.ts`. */
  hear(said: string, picks?: Picks): Promise<HeardSpeech>;
  /** Marks what is on these lists in every later answer, whichever drug list is in use. `priced` are the
   * products whose own price is known; they come before their equals. */
  mark(lists: GamotPack | undefined, priced: Priced): Promise<void>;
  /**
   * Fetches a newer list if the server has one, and leaves a loaded file alone.
   * `force` downloads the server's list whatever is in use. `onDownload` is called when the server
   * answered with a newer list and the download starts. Never rejects.
   */
  refresh(force?: boolean, onDownload?: () => void): Promise<{ state: RefreshState; info: DrugListInfo }>;
  /** Uses a CSV file from now on. `kept` is false when it could not be stored for next time. */
  loadFile(name: string, text: string): Promise<{ info: DrugListInfo; kept: boolean }>;
  /** Forgets any loaded or downloaded list. */
  restoreShipped(): Promise<DrugListInfo>;
}
