import { Asset } from 'expo-asset';
import { File, Paths } from 'expo-file-system';

import type { GamotPack } from '../market/pack';
import type { Priced } from '../market/pricePack';
import type { DrugClient, DrugListInfo } from './client.types';
import { DrugEngine } from './engine';
import { compareVersions, Pack } from './pack';
import { refreshDrugs } from './refresh';
import shipped from './shipped.json';

/** Phones have no Worker in React Native, so this runs on the app's JavaScript thread. */
let engine: DrugEngine | undefined;
let details: Pick<DrugListInfo, 'source' | 'name' | 'lostFile'> = { source: 'shipped' };
let lists: GamotPack | undefined;
let priced: Priced = [];
let loading: Promise<DrugListInfo> | undefined;
/** Counts changes of list, so that a slow download cannot undo a later choice. */
let generation = 0;

const downloaded = () => new File(Paths.document, 'drugs.pack');
/** Names the loaded file; absent for a list from the server. */
const loadedName = () => new File(Paths.document, 'drugs.name');
const info = (): DrugListInfo => ({ version: engine!.version, count: engine!.listed, ...details });

async function load(): Promise<DrugListInfo> {
  const saved = downloaded();
  const name = loadedName().exists ? await loadedName().text() : undefined;
  if (saved.exists) {
    try {
      const candidate = new DrugEngine(new Pack(await saved.text()));
      if (name !== undefined || compareVersions(candidate.version, shipped.version) > 0) {
        engine = candidate;
        details = name === undefined ? { source: 'server' } : { source: 'file', name };
        return info();
      }
    } catch (error) {
      console.warn('The stored drug list could not be read; using the shipped one.', error);
      if (name !== undefined) details = { source: 'shipped', lostFile: name };
    }
  }
  engine = await shippedEngine();
  return info();
}

async function shippedEngine() {
  const asset = Asset.fromModule(require('../../assets/data/drugs.pack') as number);
  await asset.downloadAsync();
  return new DrugEngine(new Pack(await new File(asset.localUri!).text()));
}

function write(file: File, text: string) {
  if (file.exists) file.delete();
  file.create();
  file.write(text);
}

function keep(packText: string, name?: string) {
  // Written beside the old file first, so an interrupted write cannot damage it.
  const incoming = new File(Paths.document, 'drugs.pack.new');
  write(incoming, packText);
  if (name !== undefined) write(loadedName(), name);
  else if (loadedName().exists) loadedName().delete();
  if (downloaded().exists) downloaded().delete();
  incoming.move(downloaded());
}

export const drugClient: DrugClient = {
  ready() {
    loading ??= load();
    loading.catch(() => (loading = undefined));
    return loading;
  },
  async search(query, options) {
    await this.ready();
    return engine!.search(query, options);
  },
  async hear(said, picks) {
    await this.ready();
    return engine!.hear(said, picks);
  },
  async mark(next, pricedNext) {
    await this.ready();
    lists = next;
    priced = pricedNext;
    engine!.mark(lists, priced);
  },
  async refresh(force = false, onDownload) {
    const before = await this.ready();
    if (details.source === 'file' && !force) return { state: 'idle', info: info() };
    const started = generation;
    try {
      const outcome = await refreshDrugs(force ? '' : before.version, onDownload);
      if (generation !== started) return { state: 'idle', info: info() };
      if (outcome.status === 'updated') {
        const next = new DrugEngine(new Pack(outcome.packText));
        keep(outcome.packText);
        engine = next;
        engine.mark(lists, priced);
        details = { source: 'server' };
      }
      return { state: outcome.status, info: info() };
    } catch {
      return { state: 'failed', info: info() };
    }
  },
  async loadFile(name, text) {
    await this.ready();
    const { listFromCsv } = await import('./csvFile');
    const { packText } = listFromCsv(text);
    engine = new DrugEngine(new Pack(packText));
    engine.mark(lists, priced);
    generation++;
    details = { source: 'file', name };
    let kept = true;
    try {
      keep(packText, name);
    } catch {
      kept = false;
    }
    return { info: info(), kept };
  },
  async restoreShipped() {
    await this.ready();
    engine = await shippedEngine();
    engine.mark(lists, priced);
    generation++;
    details = { source: 'shipped' };
    for (const file of [downloaded(), loadedName()]) if (file.exists) file.delete();
    return info();
  },
};
