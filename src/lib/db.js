// Локальное хранилище: очередь неотправленных данных (outbox) и кэш (kv).
// На телефоне — SQLite (@capacitor-community/sqlite), как решено в docs/decisions.md:
// точки пути и отметки по заказам (с комментариями и фото) копятся здесь без сети
// и досылаются, когда сеть появится. В браузере (разработка) — IndexedDB с тем же API.
import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite';
import { isNative } from './platform.js';

const DB_NAME = 'geoxer';

// ---------- SQLite (iOS, Android) ----------

function sqliteBackend() {
  const sqlite = new SQLiteConnection(CapacitorSQLite);
  let connP = null;

  // Одно соединение на всё приложение. Первые запросы при запуске идут
  // одновременно, поэтому ждём общий промис, а не проверяем «есть ли уже»:
  // иначе два вызова createConnection — «Connection geoxer already exists».
  function db() {
    return connP || (connP = openDb().catch((e) => { connP = null; throw e; }));
  }

  async function openDb() {
    // WebView перезагрузилась, а нативная часть осталась — сверяем списки соединений.
    const consistent = (await sqlite.checkConnectionsConsistency().catch(() => ({ result: true }))).result;
    const exists = consistent && (await sqlite.isConnection(DB_NAME, false)).result;
    const conn = exists ? await sqlite.retrieveConnection(DB_NAME, false) : await sqlite.createConnection(DB_NAME, false, 'no-encryption', 1, false);
    if (!(await conn.isDBOpen().catch(() => ({ result: false }))).result) await conn.open();
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS outbox (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        kind TEXT NOT NULL,
        org_id TEXT NOT NULL,
        shift_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `, false);
    return conn;
  }

  const row = (r) => ({ id: r.id, kind: r.kind, orgId: r.org_id, shiftId: r.shift_id, payload: JSON.parse(r.payload), createdAt: r.created_at });

  return {
    async kvGet(key) {
      const r = await (await db()).query('SELECT value FROM kv WHERE key = ?', [key]);
      const v = r.values?.[0]?.value;
      return v === undefined ? null : JSON.parse(v);
    },
    async kvSet(key, value) {
      await (await db()).run('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', [key, JSON.stringify(value)], false);
    },
    async kvDel(key) {
      await (await db()).run('DELETE FROM kv WHERE key = ?', [key], false);
    },
    async add(items) {
      const c = await db();
      const set = items.map((it) => ({
        statement: 'INSERT INTO outbox (kind, org_id, shift_id, payload, created_at) VALUES (?, ?, ?, ?, ?)',
        values: [it.kind, it.orgId, it.shiftId, JSON.stringify(it.payload), new Date().toISOString()]
      }));
      await c.executeSet(set, true);
    },
    async list(limit) {
      const r = await (await db()).query('SELECT * FROM outbox ORDER BY id LIMIT ?', [limit]);
      return (r.values || []).map(row);
    },
    async remove(ids) {
      if (!ids.length) return;
      await (await db()).run(`DELETE FROM outbox WHERE id IN (${ids.map(() => '?').join(',')})`, ids, true);
    },
    async counts() {
      const r = await (await db()).query(`SELECT kind, count(*) AS n FROM outbox GROUP BY kind`, []);
      const out = {};
      for (const v of r.values || []) out[v.kind] = v.n;
      return out;
    },
    async pending(shiftId) {
      const r = await (await db()).query(`SELECT * FROM outbox WHERE shift_id = ? AND kind <> 'point' ORDER BY id`, [shiftId]);
      return (r.values || []).map(row);
    },
    async clear() {
      const c = await db();
      await c.execute('DELETE FROM outbox; DELETE FROM kv;', true);
    }
  };
}

// ---------- IndexedDB (браузер) ----------

function idbBackend() {
  let opening = null;
  const open = () => opening || (opening = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const d = req.result;
      d.createObjectStore('outbox', { keyPath: 'id', autoIncrement: true });
      d.createObjectStore('kv');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));

  async function tx(store, mode, fn) {
    const d = await open();
    return new Promise((resolve, reject) => {
      const t = d.transaction(store, mode);
      const s = t.objectStore(store);
      let out;
      Promise.resolve(fn(s, (v) => { out = v; })).catch(reject);
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
    });
  }
  const all = (s) => new Promise((resolve) => { const r = s.getAll(); r.onsuccess = () => resolve(r.result); });

  return {
    kvGet: (key) => tx('kv', 'readonly', (s, set) => { const r = s.get(key); r.onsuccess = () => set(r.result ?? null); }),
    kvSet: (key, value) => tx('kv', 'readwrite', (s) => { s.put(JSON.parse(JSON.stringify(value)), key); }),
    kvDel: (key) => tx('kv', 'readwrite', (s) => { s.delete(key); }),
    add: (items) => tx('outbox', 'readwrite', (s) => {
      for (const it of items) s.add({ kind: it.kind, orgId: it.orgId, shiftId: it.shiftId, payload: it.payload, createdAt: new Date().toISOString() });
    }),
    list: (limit) => tx('outbox', 'readonly', async (s, set) => set((await all(s)).slice(0, limit))),
    remove: (ids) => tx('outbox', 'readwrite', (s) => { for (const id of ids) s.delete(id); }),
    counts: () => tx('outbox', 'readonly', async (s, set) => {
      const out = {};
      for (const r of await all(s)) out[r.kind] = (out[r.kind] || 0) + 1;
      set(out);
    }),
    pending: (shiftId) => tx('outbox', 'readonly', async (s, set) => set((await all(s)).filter((r) => r.shiftId === shiftId && r.kind !== 'point'))),
    clear: async () => {
      await tx('outbox', 'readwrite', (s) => { s.clear(); });
      await tx('kv', 'readwrite', (s) => { s.clear(); });
    }
  };
}

const backend = isNative ? sqliteBackend() : idbBackend();

export const kv = { get: backend.kvGet, set: backend.kvSet, del: backend.kvDel };

/** Очередь неотправленных данных. kind: start | point | complete | finish. */
export const outbox = {
  add: (item) => backend.add([item]),
  addMany: (items) => backend.add(items),
  list: (limit = 300) => backend.list(limit),
  remove: (ids) => backend.remove(ids),
  counts: () => backend.counts(),
  /** Неотправленные действия по смене (без точек) — чтобы показывать их поверх данных с сервера. */
  pending: (shiftId) => backend.pending(shiftId),
  clear: () => backend.clear()
};
