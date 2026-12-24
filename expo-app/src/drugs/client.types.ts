import type { SearchResult } from './engine';

export interface DrugListInfo {
  version: string;
  count: number;
  /** Where the list in use came from. */
  source: 'shipped' | 'downloaded';
}

export type RefreshState = 'idle' | 'checking' | 'current' | 'updated' | 'failed';

export interface DrugClient {
  /** Loads the newest list on this device. Rejects only when none can be read. */
  ready(): Promise<DrugListInfo>;
  search(query: string): Promise<SearchResult>;
  /** Fetches a newer list if the server has one. Never rejects. */
  refresh(): Promise<{ state: RefreshState; info: DrugListInfo }>;
}
