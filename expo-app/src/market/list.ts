import { observable } from '../observable';
import { listOn, type GamotPack } from './pack';
import { readGamotPack } from './read';

const state = observable<GamotPack | undefined>(undefined);
let loading: Promise<GamotPack | undefined> | undefined;

/** The GAMOT lists. Undefined when they cannot be read; the app then works without marks. */
export function loadGamot(): Promise<GamotPack | undefined> {
  loading ??= readGamotPack().then(
    (pack) => (state.set(pack), pack),
    (error) => {
      console.warn('The GAMOT list could not be read.', error);
      return (loading = undefined);
    },
  );
  return loading;
}

/** The list in effect today, once it has been read. */
export const useGamotList = () => state.use((pack) => pack && listOn(pack));
