// Смена сотрудника: маршрут на день, начало и конец смены, отметки заказов,
// запись пути и досылка данных без сети.
//
// Сотрудник видит только смены «К выполнению» (ready) и «Идёт» (active) —
// черновики оператора в приложение не попадают (их отдаёт сервер, /api/app/shifts).
//
// Все действия сначала применяются на телефоне и попадают в очередь (outbox),
// потом очередь отправляется на сервер. Поэтому без сети можно начать смену,
// отмечать заказы и завершить смену — всё уйдёт, когда сеть появится.
import { defineStore } from 'pinia';
import { App } from '@capacitor/app';
import { Network } from '@capacitor/network';
import { api } from '../lib/api.js';
import { kv, outbox } from '../lib/db.js';
import { serverNow, isoAt, toServerTime } from '../lib/clock.js';
import { startTracking, stopTracking, isTracking, currentPosition } from '../lib/tracker.js';
import { prefetchArea } from '../lib/mapdata.js';
import { todayIn, ordersWord } from '../lib/format.js';
import { useSession } from './session.js';

const POLL_MS = 30_000;

let pollTimer = null;
let flushTimer = null;
let flushing = false;
let started = false;

export const isOpen = (s) => s.status === 'assigned' || s.status === 'enroute' || s.status === 'arrived' || s.status === 'created';
const isClosed = (s) => s.status === 'done' || s.status === 'failed';

function sortStops(stops) {
  return [...stops].sort((a, b) => (a.seq ?? 1e9) - (b.seq ?? 1e9));
}

// Сохраняем заказы и отметки из старого кэша. Линию с лишним отрезком обновит сервер.
function upgradeCachedShift(shift) {
  const { start, end, endEta, ...current } = shift;
  if (!start && !end) return shift;

  current.stops = shift.stops.map(({ number, ...stop }) => stop);
  if (end?.kind === 'base' || (shift.status === 'ready' && start?.kind === 'base')) {
    current.route = [];
    current.routeM = 0;
    current.remainingM = 0;
    current.durationMin = 0;
  }
  return current;
}

export const useShift = defineStore('shift', {
  state: () => ({
    items: [], // смены текущей организации из /app/shifts
    shift: null, // текущая смена (dto)
    loading: false,
    loaded: false,
    error: null,
    actionError: null,
    online: true,
    appActive: true,
    savedAt: null, // когда маршрут сохранён на телефоне (показываем без сети)
    gps: 'idle', // ok | weak | off
    position: null,
    unsent: { point: 0, complete: 0, start: 0, finish: 0 },
    photos: {}, // фото своих отметок (orderId → dataURL), пока смена открыта
    mapBytes: null
  }),

  getters: {
    orgId: () => useSession().orgId,
    tz: (s) => s.shift?.org?.timezone || s.items[0]?.timezone || undefined,
    today(s) { return todayIn(serverNow(), this.tz); },
    active: (s) => s.shift?.status === 'active',
    stops: (s) => sortStops((s.shift?.stops || [])),
    liveStops() { return this.stops.filter((x) => x.status !== 'cancelled'); },
    openStops() { return this.liveStops.filter(isOpen); },
    closedCount() { return this.liveStops.filter(isClosed).length; },
    /** Следующий заказ по маршруту. */
    next() { return this.openStops[0] || null; },
    /** Остаток заказов в текущей смене. */
    moreText() {
      const n = this.openStops.length;
      if (!n) return '';
      return `Ещё ${n} ${ordersWord(n)} и можно завершать`;
    },
    /** Ближайшая следующая смена (на будущие дни), если сегодня смены нет. */
    upcoming() {
      return this.items.filter((x) => x.status === 'ready' && x.date > this.today).sort((a, b) => (a.date + a.shiftStart).localeCompare(b.date + b.shiftStart))[0] || null;
    },
    unsentTotal: (s) => (s.unsent.point || 0) + (s.unsent.complete || 0) + (s.unsent.start || 0) + (s.unsent.finish || 0)
  },

  actions: {
    // ---------- Запуск ----------

    async boot() {
      if (started) return;
      started = true;
      const st = await Network.getStatus().catch(() => ({ connected: navigator.onLine }));
      this.online = st.connected;
      Network.addListener('networkStatusChange', (s) => {
        const was = this.online;
        this.online = s.connected;
        if (s.connected && !was) {
          this.flush();
          this.load({ silent: true });
        }
      });
      App.addListener('appStateChange', ({ isActive }) => {
        this.appActive = isActive;
        if (isActive) {
          if (!this.active && this.gps === 'off') this.gps = 'idle'; // могли включить геолокацию в настройках
          this.flush();
          this.load({ silent: true });
        }
      });
      await this.countUnsent();
      pollTimer = setInterval(() => {
        if (!this.online || !useSession().signedIn) return;
        if (this.unsentTotal) this.flush();
        else if (this.appActive || this.active) this.load({ silent: true });
      }, POLL_MS);
    },

    reset() {
      this.items = [];
      this.actionError = null;
      this.shift = null;
      this.loaded = false;
      this.photos = {};
      stopTracking();
    },

    // ---------- Загрузка ----------

    pick(items) {
      const today = items[0]?.today || this.today;
      return (
        items.find((x) => x.status === 'active') ||
        items.filter((x) => x.status === 'ready' && x.date === today).sort((a, b) => a.shiftStart.localeCompare(b.shiftStart))[0] ||
        // Сегодняшняя смена уже завершена — экран «Смена завершена» с итогами.
        items.filter((x) => x.status === 'done' && x.date === today).sort((a, b) => b.shiftStart.localeCompare(a.shiftStart))[0] ||
        null
      );
    },

    async load({ silent = false } = {}) {
      const orgId = this.orgId;
      if (!orgId) return;
      if (!silent) this.loading = true;
      this.error = null;
      try {
        const r = await api.shifts.list();
        if (orgId !== this.orgId) return;
        this.items = r.items.filter((x) => x.orgId === orgId);
        await kv.set('shifts:' + orgId, { items: this.items });
        const cur = this.pick(this.items);
        // Свою смену, которая на телефоне уже идёт, не теряем, пока очередь не отправлена.
        const keep = this.shift && this.shift.orgId === orgId && this.shift.status === 'active' && this.unsentTotal > 0 ? this.shift : null;
        if (cur) {
          const dto = await api.shifts.get(orgId, cur.id);
          await this.setShift(dto, true);
        } else if (keep) {
          const dto = await api.shifts.get(orgId, keep.id).catch(() => null);
          if (dto) await this.setShift(dto, true);
        } else {
          await this.setShift(null, true);
        }
        this.online = true;
      } catch (e) {
        if (e.isNetwork) {
          this.online = false;
          await this.loadCached(orgId);
        } else if (e.status !== 401) {
          this.error = e.message;
          await this.loadCached(orgId);
        }
      } finally {
        this.loading = false;
        this.loaded = true;
      }
    },

    async loadCached(orgId) {
      if (this.shift?.orgId === orgId && this.loaded) return;
      const list = await kv.get('shifts:' + orgId);
      if (list) {
        this.items = list.items || [];
      }
      const cached = await kv.get('shift:' + orgId);
      if (cached?.dto) {
        this.savedAt = cached.savedAt;
        await this.setShift(upgradeCachedShift(cached.dto), false);
      }
    },

    /** Новая версия смены. fromServer — пришла с сервера (иначе — из кэша или своё изменение). */
    async setShift(dto, fromServer) {
      const orgId = this.orgId;
      if (dto) dto = await this.overlayPending(dto);
      if (fromServer && dto) this.savedAt = new Date().toISOString();
      this.shift = dto;
      if (orgId) await kv.set('shift:' + orgId, dto ? { dto, savedAt: this.savedAt } : null);
      this.syncTracking();
      if (dto && this.online) this.prefetchMap();
    },

    /** Неотправленные действия поверх данных с сервера: смена уже идёт, заказ уже отмечен и т. п. */
    async overlayPending(dto) {
      const pending = await outbox.pending(dto.id);
      if (!pending.length) return dto;
      const d = JSON.parse(JSON.stringify(dto));
      for (const p of pending) {
        if (p.kind === 'start' && d.status === 'ready') {
          d.status = 'active';
          d.startedAt = p.payload.at;
        } else if (p.kind === 'complete') {
          const s = d.stops.find((x) => x.orderId === p.payload.orderId);
          if (s && isOpen(s)) {
            s.status = p.payload.done ? 'done' : 'failed';
            s.completedAt = p.payload.at;
            s.failReason = p.payload.reason || null;
            s.resultComment = p.payload.comment || null;
            s.hasPhoto = !!p.payload.photo;
            s.eta = null;
          }
        } else if (p.kind === 'finish' && d.status === 'active') {
          d.status = 'done';
          d.endedAt = p.payload.at;
        }
      }
      return d;
    },

    // ---------- Смена ----------

    /** «Начать смену» (после экрана согласия). Без геолокации — нельзя; без сети — можно. */
    async start() {
      const sh = this.shift;
      if (!sh || sh.status !== 'ready') return;
      this.actionError = null;
      const pos = await currentPosition(); // бросает { code: 'off' }
      const at = isoAt(toServerTime(pos.time && Math.abs(Date.now() - pos.time) < 120_000 ? pos.time : Date.now()));
      await outbox.add({ kind: 'start', orgId: sh.orgId, shiftId: sh.id, payload: { lat: pos.lat, lng: pos.lng, at } });
      this.position = pos;
      await this.setShift({ ...sh, status: 'active', startedAt: at }, false);
      await this.countUnsent();
      this.flush();
    },

    /** Запись пути идёт ровно тогда, когда смена на телефоне «Идёт». */
    syncTracking() {
      const sh = this.shift;
      if (sh?.status === 'active') {
        if (!isTracking()) {
          startTracking({
            intervalSec: sh.tracking?.intervalSec || 15,
            title: `Geoxer · ${sh.orgName}`,
            text: sh.title ? 'Идёт передача геолокации · ' + sh.title : 'Идёт передача геолокации',
            onStatus: (s) => { this.gps = s; },
            onPosition: (loc) => { this.position = loc; },
            onPoint: (p) => this.addPoint(p)
          }).catch(() => { this.gps = 'off'; });
        }
      } else if (isTracking()) {
        stopTracking();
        this.gps = 'idle';
      }
    },

    async addPoint(p) {
      const sh = this.shift;
      if (!sh || sh.status !== 'active') return;
      await outbox.add({ kind: 'point', orgId: sh.orgId, shiftId: sh.id, payload: { t: isoAt(toServerTime(p.time)), lat: p.lat, lng: p.lng } });
      this.unsent.point = (this.unsent.point || 0) + 1;
      // В фоне Android WebView почти не запускает таймеры (setTimeout/setInterval),
      // а вызовы от службы геолокации приходят — поэтому отправляем сразу.
      if (this.appActive) this.flushSoon();
      else this.flush();
    },

    /** Отметка заказа «Выполнен» / «Не выполнен» с комментарием и фото. */
    async complete(orderId, { done, reason, comment, photo }) {
      const sh = this.shift;
      if (!sh) return;
      this.actionError = null;
      const at = isoAt();
      await outbox.add({
        kind: 'complete', orgId: sh.orgId, shiftId: sh.id,
        payload: { orderId, done, reason: done ? null : reason, comment: comment?.trim() || null, photo: photo || null, at }
      });
      if (photo) this.photos = { ...this.photos, [orderId]: photo };
      const d = JSON.parse(JSON.stringify(sh));
      const s = d.stops.find((x) => x.orderId === orderId);
      if (s) {
        s.status = done ? 'done' : 'failed';
        s.completedAt = at;
        s.failReason = done ? null : reason;
        s.resultComment = comment?.trim() || null;
        s.hasPhoto = !!photo;
        s.eta = null;
      }
      await this.setShift(d, false);
      await this.countUnsent();
      this.flush();
    },

    /** «Завершить смену». Оставшиеся заказы сервер вернёт оператору как невыполненные. */
    async finish() {
      const sh = this.shift;
      if (!sh || sh.status !== 'active') return;
      const at = isoAt();
      await outbox.add({ kind: 'finish', orgId: sh.orgId, shiftId: sh.id, payload: { at } });
      await stopTracking();
      this.gps = 'idle';
      const d = { ...sh, status: 'done', endedAt: at };
      this.shift = d;
      await kv.set('shift:' + sh.orgId, { dto: d, savedAt: this.savedAt });
      this.photos = {};
      await this.countUnsent();
      await this.flush();
      if (this.online) this.load({ silent: true });
    },

    /** «Перестроить» — пересчитать маршрут от текущего места (нужна сеть). */
    async recalculate() {
      const sh = this.shift;
      if (!sh) return;
      await this.flush();
      const dto = await api.shifts.recalculate(sh.orgId, sh.id);
      await this.setShift(dto, true);
    },

    // ---------- Очередь ----------

    async countUnsent() {
      this.unsent = { point: 0, complete: 0, start: 0, finish: 0, ...(await outbox.counts()) };
    },

    flushSoon() {
      if (flushTimer) return;
      flushTimer = setTimeout(() => { flushTimer = null; this.flush(); }, 1500);
    },

    /** Отправляет очередь по порядку. Без сети — остаётся до следующей попытки. */
    async flush() {
      // Защита от зависшей отправки: если прошлая идёт дольше 2 минут — не ждём её.
      if ((flushing && Date.now() - flushing < 120_000) || !useSession().signedIn) return;
      flushing = Date.now();
      let last = null;
      try {
        for (;;) {
          const items = await outbox.list(500);
          if (!items.length) break;
          const head = items[0];
          let batch = [head];
          if (head.kind === 'point') {
            batch = [];
            for (const it of items) {
              if (it.kind !== 'point' || it.shiftId !== head.shiftId) break;
              batch.push(it);
            }
          }
          try {
            const p = head.payload;
            if (head.kind === 'start') last = await api.shifts.start(head.orgId, head.shiftId, p);
            else if (head.kind === 'point') last = (await api.shifts.points(head.orgId, head.shiftId, batch.map((b) => b.payload))).shift;
            else if (head.kind === 'complete') {
              const { orderId, ...body } = p;
              last = await api.shifts.complete(head.orgId, head.shiftId, orderId, body);
            } else if (head.kind === 'finish') last = await api.shifts.finish(head.orgId, head.shiftId, p);
            await outbox.remove(batch.map((b) => b.id));
            this.online = true;
          } catch (e) {
            if (e.isNetwork) { this.online = false; break; }
            if (e.status === 401 || e.status >= 500) break;
            // Сервер не примет это никогда (заказ отменил оператор, смену закрыли
            // автоматически и т. п.) — убираем из очереди, чтобы не мешало остальному.
            await outbox.remove(batch.map((b) => b.id));
            if (head.kind === 'start') {
              this.actionError = 'Смену не удалось начать: ' + e.message;
              await this.dropShift(head.shiftId);
            } else if (head.kind === 'complete' && e.code === 'order_closed') {
              this.actionError = 'Заказ уже закрыт на сервере.';
            } else if (head.kind === 'point' && e.code === 'bad_status') {
              await this.dropShift(head.shiftId);
            }
          }
        }
      } finally {
        flushing = false;
        await this.countUnsent();
      }
      if (last && last.id === this.shift?.id) await this.setShift(last, true);
    },

    /** Смена на сервере уже не идёт — убрать её точки из очереди и остановить запись. */
    async dropShift(shiftId) {
      const rest = (await outbox.list(100000)).filter((x) => x.shiftId === shiftId && x.kind === 'point');
      await outbox.remove(rest.map((x) => x.id));
      if (this.shift?.id === shiftId) {
        await stopTracking();
        this.gps = 'idle';
      }
    },

    // ---------- Карта района без сети ----------

    async prefetchMap() {
      const sh = this.shift;
      if (!sh || !['ready', 'active'].includes(sh.status)) return;
      const pts = sh.stops.map((s) => ({ lat: s.lat, lng: s.lng }));
      if (this.position) pts.push(this.position);
      if (!pts.length) return;
      const key = sh.id + ':' + sh.stops.map((s) => s.orderId).sort().join(',');
      try {
        const b = await prefetchArea(pts, key);
        if (b != null) this.mapBytes = b;
      } catch {
        /* карта района — не обязательна */
      }
    }
  }
});
