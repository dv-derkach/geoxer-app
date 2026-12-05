// Карта в приложении — та же, что в веб-панели: стиль /map/style.json, векторные
// тайлы PMTiles и шрифты подписей с сервера Geoxer компании (без внешних тайловых
// серверов). Отличие — карта должна работать без сети:
//  - тайлы и шрифты идут через свои протоколы MapLibre (gxtiles://, gxglyphs://),
//    которые сначала смотрят в кэш на телефоне (IndexedDB), потом в сеть;
//  - при начале смены (и когда маршрут на день уже загружен) район маршрута
//    скачивается заранее: тайлы z10–14 вокруг точек с запасом 1,5 км.
// Если на сервере нет /map/style.json (не собраны тайлы: scripts/prepare-geodata.sh),
// карта берёт растровые тайлы OSM — без офлайн-кэша.
import { addProtocol, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { PMTiles } from 'pmtiles';
import { getServer } from './api.js';
import { kv } from './db.js';

setWorkerUrl(workerUrl);

const RASTER_STYLE = {
  version: 8,
  sources: {
    osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19, attribution: '© участники OpenStreetMap' }
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#E3E7EC' } },
    { id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-saturation': -0.45, 'raster-contrast': -0.05 } }
  ]
};

// ---------- Кэш (IndexedDB, отдельная база) ----------

let dbp = null;
function cacheDb() {
  return dbp || (dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open('geoxer-map', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  }));
}
async function cacheGet(key) {
  const d = await cacheDb();
  return new Promise((resolve) => {
    const r = d.transaction('files').objectStore('files').get(key);
    r.onsuccess = () => resolve(r.result ?? null);
    r.onerror = () => resolve(null);
  });
}
async function cachePut(key, value) {
  const d = await cacheDb();
  return new Promise((resolve) => {
    const t = d.transaction('files', 'readwrite');
    t.objectStore('files').put(value, key);
    t.oncomplete = () => resolve();
    t.onerror = () => resolve();
  });
}
async function cacheClear() {
  const d = await cacheDb();
  return new Promise((resolve) => {
    const t = d.transaction('files', 'readwrite');
    t.objectStore('files').clear();
    t.oncomplete = () => resolve();
  });
}

// ---------- Протоколы ----------

let archive = null; // PMTiles сервера
let archiveUrl = '';
let tilejson = null;

function pm() {
  const url = getServer() + '/map/region.pmtiles';
  if (!archive || archiveUrl !== url) {
    archive = new PMTiles(url);
    archiveUrl = url;
    tilejson = null;
  }
  return archive;
}

async function getTileJson() {
  if (tilejson) return tilejson;
  const key = 'tilejson';
  try {
    const p = pm();
    const h = await p.getHeader();
    const meta = await p.getMetadata().catch(() => ({}));
    tilejson = {
      tilejson: '3.0.0',
      scheme: 'xyz',
      tiles: ['gxtiles://{z}/{x}/{y}'],
      minzoom: h.minZoom,
      maxzoom: h.maxZoom,
      bounds: [h.minLon, h.minLat, h.maxLon, h.maxLat],
      vector_layers: meta?.vector_layers || [],
      attribution: '© OpenMapTiles © участники OpenStreetMap',
      etag: h.etag || String(h.rootDirectoryOffset) + ':' + h.numTileEntries
    };
    const prev = await cacheGet(key);
    if (prev && prev.etag !== tilejson.etag) await cacheClear(); // на сервере новая карта
    await cachePut(key, tilejson);
  } catch {
    tilejson = await cacheGet(key);
    if (!tilejson) throw new Error('нет карты');
  }
  return tilejson;
}

async function tile(z, x, y, signal) {
  const key = `t/${z}/${x}/${y}`;
  const hit = await cacheGet(key);
  if (hit) return hit;
  try {
    const r = await pm().getZxy(z, x, y, signal);
    const data = r?.data || new ArrayBuffer(0);
    await cachePut(key, data);
    return data;
  } catch (e) {
    if (signal?.aborted) throw e;
    return new ArrayBuffer(0); // нет сети и тайла нет в кэше — пустой тайл
  }
}

async function glyphs(stack, range) {
  const key = `g/${stack}/${range}`;
  const hit = await cacheGet(key);
  if (hit) return hit;
  try {
    const r = await fetch(`${getServer()}/map/fonts/${encodeURIComponent(stack)}/${range}.pbf`);
    if (!r.ok) throw new Error(r.status);
    const data = await r.arrayBuffer();
    await cachePut(key, data);
    return data;
  } catch {
    return new ArrayBuffer(0);
  }
}

let registered = false;
function registerProtocols() {
  if (registered) return;
  registered = true;
  addProtocol('gxtiles', async (params, ctrl) => {
    const path = params.url.slice('gxtiles://'.length);
    if (path === 'tilejson') return { data: await getTileJson() };
    const [z, x, y] = path.split('/').map(Number);
    return { data: await tile(z, x, y, ctrl?.signal) };
  });
  addProtocol('gxglyphs', async (params) => {
    const [stack, range] = decodeURIComponent(params.url.slice('gxglyphs://'.length)).split('|');
    return { data: await glyphs(stack, range) };
  });
}

// ---------- Стиль ----------

let stylePromise = null;
let styleServer = '';
let vector = false;

async function loadStyle() {
  registerProtocols();
  let style = null;
  try {
    const r = await fetch(getServer() + '/map/style.json', { headers: { Accept: 'application/json' }, cache: 'no-store' });
    if (r.ok && String(r.headers.get('content-type') || '').includes('json')) {
      style = await r.json();
      await cachePut('style', style);
    }
  } catch {
    style = null;
  }
  if (!style) style = await cacheGet('style');
  if (!style) {
    vector = false;
    return RASTER_STYLE;
  }
  vector = true;
  style = JSON.parse(JSON.stringify(style));
  for (const src of Object.values(style.sources || {})) {
    if (src.type === 'vector' && typeof src.url === 'string' && src.url.startsWith('pmtiles://')) src.url = 'gxtiles://tilejson';
  }
  style.glyphs = 'gxglyphs://{fontstack}|{range}';
  return style;
}

/** Стиль карты для текущего сервера (с кэшем на время работы приложения). */
export function mapStyle() {
  if (!stylePromise || styleServer !== getServer()) {
    styleServer = getServer();
    stylePromise = loadStyle();
  }
  return stylePromise;
}

export function resetMapStyle() {
  stylePromise = null;
}

// ---------- Карта района без сети ----------

function lng2tile(lng, z) { return Math.floor(((lng + 180) / 360) * 2 ** z); }
function lat2tile(lat, z) {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
}

/**
 * Скачивает район маршрута (точки, линия, позиция) для работы без сети.
 * Возвращает размер сохранённой карты в байтах.
 */
export async function prefetchArea(points, key) {
  if (!points.length) return null;
  const style = await mapStyle();
  if (!vector) return null;
  const done = await kv.get('map:area');
  if (done && done.key === key && done.server === getServer()) return done.bytes;

  const tj = await getTileJson();
  let minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
  for (const p of points) {
    minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat);
    minLng = Math.min(minLng, p.lng); maxLng = Math.max(maxLng, p.lng);
  }
  const pad = 0.0135; // ~1,5 км
  const padLng = pad / Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  minLat -= pad; maxLat += pad; minLng -= padLng; maxLng += padLng;

  const jobs = [];
  const zMax = Math.min(14, tj.maxzoom ?? 14);
  for (let z = Math.max(10, tj.minzoom ?? 0); z <= zMax; z++) {
    const x0 = lng2tile(minLng, z), x1 = lng2tile(maxLng, z);
    const y0 = lat2tile(maxLat, z), y1 = lat2tile(minLat, z);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push([z, x, y]);
  }
  if (jobs.length > 4000) jobs.length = 4000; // защита от огромного района

  let bytes = 0;
  const queue = jobs.slice();
  async function worker() {
    while (queue.length) {
      const [z, x, y] = queue.shift();
      const d = await tile(z, x, y);
      bytes += d?.byteLength || 0;
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));

  // Шрифты подписей: латиница, кириллица, знаки.
  const stacks = new Set();
  for (const l of style.layers || []) {
    const f = l.layout?.['text-font'];
    if (Array.isArray(f) && f.every((s) => typeof s === 'string')) stacks.add(f.join(','));
  }
  for (const s of stacks) for (const range of ['0-255', '1024-1279', '8192-8447']) bytes += (await glyphs(s, range))?.byteLength || 0;

  await kv.set('map:area', { key, server: getServer(), bytes, at: new Date().toISOString(), tiles: jobs.length });
  return bytes;
}

export async function offlineMapInfo() {
  return kv.get('map:area');
}
