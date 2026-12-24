import { attachKeyChannel, type KeyChannel } from './key-handoff.js';
import {
  exclusively, fieldsOf, holdShared, normalise, sqliteFile,
  type FhirResource, type Query, type ResourceStore, type StoreOptions,
} from './store.js';
import type { Migrate, Vault } from './vault.js';

const PUT = 'INSERT OR REPLACE INTO resource(type,id,name,birthDate,identifier,json) VALUES(?,?,?,?,?,?)';

/** Encrypted SQLite, through the same worker and protocol the OHS engine uses. */
export class SqliteStore implements ResourceStore {
  #next = 0;
  #waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  #statements = new Map<string, Promise<number>>();
  #databaseId = -1;
  #held?: { release(): Promise<void> };

  private constructor(
    readonly backend: 'opfs' | 'opfs-sahpool',
    private vault: Vault,
    private worker: Worker,
    readonly channel: KeyChannel,
  ) {
    worker.onmessage = ({ data }) => {
      const w = this.#waiting.get(data.id);
      this.#waiting.delete(data.id);
      if (data.error) w?.reject(new Error(data.error));
      else w?.resolve(data.data);
    };
    worker.onerror = (e) => this.#failAll(new Error(e.message || 'The storage worker failed'));
  }

  static async open(backend: 'opfs' | 'opfs-sahpool', o: StoreOptions): Promise<SqliteStore> {
    if (!o.workerUrl) throw new Error('workerUrl is required for SQLite storage');
    const worker = new Worker(o.workerUrl, { type: 'module' });
    const failed = new Promise<never>((_, reject) => {
      worker.addEventListener('error', () => reject(new Error('The storage worker did not start')), { once: true });
    });
    const channel = await Promise.race([
      attachKeyChannel(worker, { keys: o.vault.sqliteKeys, vfs: backend, assetBase: o.assetBase }),
      failed,
    ]);
    const store = new SqliteStore(backend, o.vault, worker, channel);
    try {
      await store.#connect();
      return store;
    } catch (e) {
      worker.terminate();
      throw e;
    }
  }

  async #connect() {
    const { databaseId } = await this.#send({ cmd: 'open', fileName: sqliteFile(this.vault.name) });
    this.#databaseId = databaseId;
    for (const sql of [
      `CREATE TABLE IF NOT EXISTS resource(type TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL,
         birthDate TEXT NOT NULL, identifier TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY(type,id)) WITHOUT ROWID`,
      'CREATE INDEX IF NOT EXISTS resource_name ON resource(type,name,id)',
      'CREATE INDEX IF NOT EXISTS resource_birth ON resource(type,birthDate)',
    ]) {
      await this.#run(sql);
    }
    this.#held = await holdShared(this.vault.name);
  }

  #send(data: object): Promise<any> {
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      this.#waiting.set(id, { resolve, reject });
      this.worker.postMessage({ id, data });
    });
  }
  #failAll(e: Error) {
    this.#waiting.forEach((w) => w.reject(e));
    this.#waiting.clear();
  }

  async #run(sql: string, bindings: unknown[] = []): Promise<any[][]> {
    let statement = this.#statements.get(sql);
    if (!statement) {
      statement = this.#send({ cmd: 'prepare', databaseId: this.#databaseId, sql }).then((r) => r.statementId);
      this.#statements.set(sql, statement);
      statement.catch(() => this.#statements.delete(sql));
    }
    return (await this.#send({ cmd: 'step', statementId: await statement, bindings })).rows;
  }

  async put(...resources: FhirResource[]) {
    const rows = resources.map((r) => {
      const f = fieldsOf(r);
      return [r.resourceType, r.id, f.name, f.birthDate, f.identifier, JSON.stringify(r)];
    });
    await this.#send({ cmd: 'batch', databaseId: this.#databaseId, sql: PUT, rows });
  }
  async get(type: string, id: string) {
    const [row] = await this.#run('SELECT json FROM resource WHERE type=? AND id=?', [type, id]);
    return row && JSON.parse(row[0]);
  }
  async delete(type: string, id: string) {
    await this.#run('DELETE FROM resource WHERE type=? AND id=?', [type, id]);
  }
  async count(type: string) {
    return (await this.#run('SELECT count(*) FROM resource WHERE type=?', [type]))[0]![0];
  }
  async search(type: string, q: Query = {}) {
    let where = 'type=?';
    const bindings: unknown[] = [type];
    const contains = (column: string, text: string) => {
      where += ` AND instr(${column},?)>0`;
      bindings.push(text);
    };
    if (q.name) contains("' '||name", ' ' + normalise(q.name));
    if (q.identifier) contains('identifier', `\n${q.identifier}\n`);
    if (q.birthDate) {
      where += ' AND birthDate=?';
      bindings.push(q.birthDate);
    }
    const rows = await this.#run(`SELECT json FROM resource WHERE ${where} ORDER BY name,id LIMIT ?`, [...bindings, q.limit ?? -1]);
    return rows.map((r) => JSON.parse(r[0]));
  }

  migrate: Migrate = async (from, to) => {
    await this.#held?.release();
    try {
      await exclusively(this.vault.name, async () => {
        const keys = [await from.sqlite(), await to.sqlite()];
        await this.channel.rekey([sqliteFile(this.vault.name)], keys);
      });
    } finally {
      this.#statements.clear();
      await this.#connect(); // the vault still offers both keys here
    }
  };

  async close() {
    await this.channel.lock().catch(() => {});
    this.worker.terminate();
    this.#failAll(new Error('The store is closed'));
    await this.#held?.release();
  }
}
