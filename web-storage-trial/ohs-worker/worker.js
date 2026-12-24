/*
 * Encrypted replacement for the OHS Kotlin FHIR engine's `sqlite-wasm-worker/worker.js`.
 *
 * Derived from engine/src/webMain/npm/sqlite-wasm-worker/worker.js in
 * https://github.com/ohs-foundation/kotlin-fhir-engine (commit 0aac5e5, v2.0.0-alpha05),
 * Copyright 2026 Open Health Stack Foundation, Apache License 2.0. Changes: SQLite3MultipleCiphers in
 * place of @sqlite.org/sqlite-wasm, a private key channel, and the `batch` command.
 *
 * Main channel: the engine's protocol, unchanged ({id, data:{cmd: open|prepare|step|close}}).
 * Key channel:  a MessagePort the page sends in answer to our hello (see src/key-handoff.ts). Nothing
 *               about keys ever travels on the main channel or over BroadcastChannel.
 *
 * It fails closed: with no key channel, no key, a wrong key or no encrypting VFS, `open` returns an
 * error. It never falls back to an unencrypted file.
 */

const HANDOFF_TIMEOUT_MS = 30000;

let sqlite3 = null;
let vfsName = null; // the encrypting VFS in use
let keyPort = null;
let config = null; // {vfs, assetBase}
const pendingReplies = new Map();
let nextAsk = 0;

const databases = new Map(); // databaseId -> {db, fileName}
const statements = new Map(); // statementId -> {stmt, databaseId}
let nextDatabaseId = 0;
let nextStatementId = 0;

class CodedError extends Error {}
// The engine's driver parses "sqlite3 result code N: text" into its SQLiteException.
const coded = (code, text) => new CodedError(`sqlite3 result code ${code}: ${text}`);
const NOTADB = 26;
const AUTH = 23;
const CANTOPEN = 14;

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** Asks the page for the current keys. Null when the vault is locked. */
function askForKeys() {
    return new Promise((resolve) => {
        const ask = nextAsk++;
        pendingReplies.set(ask, resolve);
        keyPort.postMessage({op: 'needKey', ask});
    });
}

function rawOpen(fileName) {
    // SAH pool paths must be absolute. The opfs VFS treats "x.db" and "/x.db" alike.
    const path = fileName.startsWith('/') ? fileName : '/' + fileName;
    return new sqlite3.oo1.DB({filename: `file:${encodeURI(path)}?vfs=${vfsName}`, flags: 'c'});
}

/** Opens and authenticates with `key`; null when this key does not fit the file. */
function openWithKey(fileName, key) {
    const db = rawOpen(fileName);
    try {
        const {capi} = sqlite3;
        const text = 'raw:' + hex(key);
        const rc = capi.sqlite3_key(db, text, text.length);
        if (rc) throw coded(rc, 'could not set the database key');
        // The stock opfs VFS sets this from a post-open hook that a wrapped VFS does not trigger.
        capi.sqlite3_busy_timeout(db, 10000);
        db.selectValue('SELECT count(*) FROM sqlite_master'); // first read authenticates page 1
        db.exec('PRAGMA temp_store=MEMORY; PRAGMA encrypt_temp_db=ON;'); // no temp file in the clear
        return db;
    } catch (error) {
        db.close();
        if (error.resultCode === NOTADB) return null;
        throw error;
    }
}

/** Tries each key in order: more than one only while a data-key rotation is unfinished. */
function openEncrypted(fileName, keys) {
    for (let i = 0; i < keys.length; i++) {
        const db = openWithKey(fileName, keys[i]);
        if (db) return {db, keyIndex: i};
    }
    throw coded(NOTADB, 'wrong key, or the file is damaged or not encrypted');
}

async function openRequest(id, {fileName}) {
    let db;
    if (fileName === ':memory:') {
        db = new sqlite3.oo1.DB(':memory:');
    } else {
        const keys = await askForKeys();
        if (!keys) throw coded(AUTH, 'storage is locked');
        try {
            db = openEncrypted(fileName, keys).db;
        } finally {
            keys.forEach((k) => k.fill(0));
        }
    }
    const databaseId = nextDatabaseId++;
    databases.set(databaseId, {db, fileName});
    postMessage({id, data: {databaseId}});
}

function getDatabase(databaseId) {
    const entry = databases.get(databaseId);
    if (!entry) throw new Error('Invalid database ID: ' + databaseId);
    return entry.db;
}

function prepareRequest(id, {databaseId, sql}) {
    const stmt = getDatabase(databaseId).prepare(sql);
    const statementId = nextStatementId++;
    statements.set(statementId, {stmt, databaseId});
    const columnNames = [];
    for (let i = 0; i < stmt.columnCount; i++) {
        columnNames.push(sqlite3.capi.sqlite3_column_name(stmt, i));
    }
    postMessage({
        id,
        data: {statementId, parameterCount: sqlite3.capi.sqlite3_bind_parameter_count(stmt), columnNames},
    });
}

function stepRequest(id, {statementId, bindings}) {
    const entry = statements.get(statementId);
    if (!entry) throw new Error('Invalid statement ID: ' + statementId);
    const {stmt} = entry;
    const rows = [];
    const columnTypes = [];
    stmt.reset();
    stmt.clearBindings();
    for (let i = 0; i < bindings.length; i++) stmt.bind(i + 1, bindings[i]);
    while (stmt.step()) {
        if (!columnTypes.length) {
            for (let i = 0; i < stmt.columnCount; i++) {
                columnTypes.push(sqlite3.capi.sqlite3_column_type(stmt, i));
            }
        }
        rows.push(stmt.get([]));
    }
    postMessage({id, data: {rows, columnTypes}});
}

/** Not in the engine's protocol: one statement over many rows in one transaction, for the TS store. */
function batchRequest(id, {databaseId, sql, rows}) {
    const db = getDatabase(databaseId);
    db.exec('BEGIN IMMEDIATE');
    try {
        const stmt = db.prepare(sql);
        try {
            for (const row of rows) stmt.bind(row).stepReset();
        } finally {
            stmt.finalize();
        }
        db.exec('COMMIT');
    } catch (error) {
        // SQLite may have rolled back by itself (disk full). Report the first error, not the second.
        if (!sqlite3.capi.sqlite3_get_autocommit(db)) db.exec('ROLLBACK');
        throw error;
    }
    postMessage({id, data: {changes: rows.length}});
}

// The driver sends close one-way: a reply would fail every request still pending on that driver.
function closeRequest(id, {statementId, databaseId}) {
    if (statementId != null) {
        statements.get(statementId)?.stmt.finalize();
        statements.delete(statementId);
    }
    if (databaseId != null) closeDatabase(databaseId);
}

function closeDatabase(databaseId) {
    for (const [sid, s] of statements) {
        if (s.databaseId === databaseId) {
            s.stmt.finalize();
            statements.delete(sid);
        }
    }
    databases.get(databaseId)?.db.close();
    databases.delete(databaseId);
}

const closeAll = () => [...databases.keys()].forEach(closeDatabase);

const commands = {
    open: openRequest,
    prepare: prepareRequest,
    step: stepRequest,
    batch: batchRequest,
    close: closeRequest,
};

async function handleRequest(msg) {
    const id = msg?.id;
    const cmd = msg?.data?.cmd;
    try {
        if (msg?.data == null) throw new Error("Invalid request, missing 'data'.");
        if (cmd == null) throw new Error("Invalid request, missing 'cmd'.");
        if (!Object.hasOwn(commands, cmd)) throw new Error(`Invalid request, unknown command: '${cmd}'.`);
        await ready;
        await commands[cmd](id, msg.data);
    } catch (error) {
        if (cmd === 'close') console.error('Closing failed: ' + error.message);
        else postMessage({id, error: error.message});
    }
}

/** Requests from the page over the key channel. Every one is answered with {op:'done', ref}. */
const controls = {
    /** Closes every database. The engine keeps dead ids afterwards, so its page must reload. */
    lock: closeAll,
    /** Rewrites each file under keys[last]. Skips a file already there, so it can be re-run. */
    rekey({files, keys}) {
        closeAll();
        for (const fileName of files) {
            const {db, keyIndex} = openEncrypted(fileName, keys);
            try {
                if (keyIndex !== keys.length - 1) {
                    const text = 'raw:' + hex(keys[keys.length - 1]);
                    const rc = sqlite3.capi.sqlite3_rekey(db, text, text.length);
                    if (rc) throw coded(rc, 'rekey failed');
                }
            } finally {
                db.close();
            }
        }
        keys.forEach((k) => k.fill(0));
    },
    info: () => ({
        vfs: vfsName,
        sqlite: sqlite3.version.libVersion,
        cipher: sqlite3.capi.sqlite3mc_version(),
        open: [...databases.values()].map(({db, fileName}) => ({
            fileName,
            journalMode: db.selectValue('PRAGMA journal_mode'),
            tempStore: db.selectValue('PRAGMA temp_store'),
            cipherName: db.selectValue('PRAGMA cipher'),
        })),
    }),
};

async function handleControl({op, ref, ...args}) {
    try {
        await ready;
        keyPort.postMessage({op: 'done', ref, result: await controls[op](args)});
    } catch (error) {
        keyPort.postMessage({op: 'done', ref, error: error.message});
    }
}

// Strict arrival order, although `open` waits for the page's key.
let tail = Promise.resolve();
const enqueue = (task) => { tail = tail.then(task); };

let gotPort;
const portArrived = new Promise((resolve, reject) => {
    gotPort = resolve;
    setTimeout(() => reject(coded(AUTH, 'no key channel: install the key handoff before the engine starts')),
        HANDOFF_TIMEOUT_MS);
});

onmessage = (e) => {
    if (e.data?.__rxKeyPort) {
        if (keyPort) return; // only the first one counts
        keyPort = e.data.__rxKeyPort;
        config = e.data.config;
        keyPort.onmessage = ({data}) => {
            if (data.op === 'key') {
                pendingReplies.get(data.ask)?.(data.keys);
                pendingReplies.delete(data.ask);
            } else if (Object.hasOwn(controls, data.op)) {
                enqueue(() => handleControl(data));
            }
        };
        gotPort();
        return;
    }
    enqueue(() => handleRequest(e.data));
};

/**
 * Works around a defect in SQLite3MultipleCiphers 2.8.0 for WebAssembly. The OPFS VFSes copy xSleep and
 * xRandomness from SQLite's default VFS, but there the default VFS is already the cipher wrapper, whose
 * functions look for a wrapped VFS that an OPFS VFS does not have. The first time two tabs collide on a
 * lock, SQLite sleeps and the worker dies with "indirect call to null".
 */
function repairVfs(lib, name) {
    const {capi, wasm} = lib;
    const vfs = new capi.sqlite3_vfs(capi.sqlite3_vfs_find(name));
    const cell = globalThis.SharedArrayBuffer && new Int32Array(new SharedArrayBuffer(4));
    vfs.$xSleep = wasm.installFunction('i(pi)', (_vfs, microseconds) => {
        if (cell) Atomics.wait(cell, 0, 0, microseconds / 1000);
        return microseconds;
    });
    vfs.$xRandomness = wasm.installFunction('i(pip)', (_vfs, length, out) => {
        const at = Number(out);
        wasm.heap8u().set(crypto.getRandomValues(new Uint8Array(length)), at);
        return length;
    });
    vfs.dispose(); // frees only the JS wrapper, not SQLite's struct
}

async function start() {
    await portArrived;
    const base = config.assetBase ?? new URL('sqlite3mc/', self.location.href).href;
    // Served as plain files, not bundled: SQLite starts its own OPFS helper worker by URL.
    const {default: init} = await import(/* webpackIgnore: true */ /* @vite-ignore */ base + 'sqlite3.mjs');
    const lib = await init({print() {}, printErr() {}});
    const inner = config.vfs ?? 'opfs';
    if (inner === 'opfs-sahpool') {
        await lib.installOpfsSAHPoolVfs({name: 'opfs-sahpool', directory: '/.rx-sahpool', initialCapacity: 6});
    }
    if (!lib.capi.sqlite3_vfs_find(inner)) {
        throw coded(CANTOPEN, `browser storage '${inner}' is not available here`);
    }
    repairVfs(lib, inner);
    const rc = lib.capi.sqlite3mc_vfs_create(inner, 0);
    if (rc || !lib.capi.sqlite3_vfs_find('multipleciphers-' + inner)) {
        throw coded(CANTOPEN, 'the encrypting VFS could not be created');
    }
    vfsName = 'multipleciphers-' + inner;
    sqlite3 = lib;
}

const ready = start().catch((error) => {
    const e = error instanceof CodedError ? error : coded(CANTOPEN, String(error?.message ?? error));
    throw e;
});
ready.catch(() => {}); // reported by each request that needs it

postMessage({__rxHello: 1});
