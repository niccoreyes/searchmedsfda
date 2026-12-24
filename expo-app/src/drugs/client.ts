import { Asset } from 'expo-asset';
import { File, Paths } from 'expo-file-system';

import type { DrugClient, DrugListInfo } from './client.types';
import { DrugEngine } from './engine';
import { compareVersions, Pack } from './pack';
import { refreshDrugs } from './refresh';
import shipped from './shipped.json';

/** Phones have no Worker in React Native, so this runs on the app's JavaScript thread. */
let engine: DrugEngine | undefined;
let source: DrugListInfo['source'] = 'shipped';
let loading: Promise<DrugListInfo> | undefined;

const downloaded = () => new File(Paths.document, 'drugs.pack');
const info = (): DrugListInfo => ({ version: engine!.version, count: engine!.count, source });

async function load(): Promise<DrugListInfo> {
  const saved = downloaded();
  if (saved.exists) {
    try {
      const candidate = new DrugEngine(new Pack(await saved.text()));
      if (compareVersions(candidate.version, shipped.version) > 0) {
        engine = candidate;
        source = 'downloaded';
        return info();
      }
    } catch (error) {
      console.warn('The downloaded drug list could not be read; using the shipped one.', error);
    }
  }
  const asset = Asset.fromModule(require('../../assets/data/drugs.pack') as number);
  await asset.downloadAsync();
  engine = new DrugEngine(new Pack(await new File(asset.localUri!).text()));
  return info();
}

export const drugClient: DrugClient = {
  ready() {
    loading ??= load();
    loading.catch(() => (loading = undefined));
    return loading;
  },
  async search(query) {
    await this.ready();
    return engine!.search(query);
  },
  async refresh() {
    const before = await this.ready();
    try {
      const outcome = await refreshDrugs(before.version);
      if (outcome.status === 'updated') {
        const next = new DrugEngine(new Pack(outcome.packText));
        // Written beside the old file first, so an interrupted write cannot damage it.
        const incoming = new File(Paths.document, 'drugs.pack.new');
        if (incoming.exists) incoming.delete();
        incoming.create();
        incoming.write(outcome.packText);
        if (downloaded().exists) downloaded().delete();
        incoming.move(downloaded());
        engine = next;
        source = 'downloaded';
      }
      return { state: outcome.status, info: info() };
    } catch {
      return { state: 'failed', info: before };
    }
  },
};
