<template>
  <!-- maplibre-gl.css ставит контейнеру position: relative, поэтому размер задаёт обёртка -->
  <div class="absolute inset-0 bg-map">
    <div ref="el" class="w-full h-full" :aria-label="ariaLabel" role="img"></div>
  </div>
</template>

<script setup>
// Карта маршрута смены (MapLibre GL, тот же стиль и тайлы, что в веб-панели).
// Линия маршрута по дорогам с белой подложкой, точки заказов с номерами по
// порядку обхода, база — тёмный квадрат с домиком, «я» — синяя точка.
import { onMounted, onBeforeUnmount, ref, watch, computed } from 'vue';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { mapStyle } from '../lib/mapdata.js';

const props = defineProps({
  shift: Object,
  stops: { type: Array, default: () => [] }, // по порядку маршрута, без отменённых
  nextId: String,
  position: Object,
  gps: String,
  padding: { type: Object, default: () => ({ top: 80, bottom: 80, left: 40, right: 40 }) },
  focus: Object, // мини-карта заказа: одна точка
  interactive: { type: Boolean, default: true },
  showRoute: { type: Boolean, default: true }
});
const emit = defineEmits(['select']);

const el = ref(null);
let map = null;
let markers = [];
let me = null;
let fitted = false;
let userMoved = false; // пользователь сам двигал карту — не вписываем маршрут заново
let ready = false;

const ariaLabel = computed(() => (props.focus ? 'Точка заказа на карте' : `Маршрут: ${props.stops.length} точек`));

const HOUSE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="#fff"><path d="M4 20v-9l8-6 8 6v9z"/></svg>';
const CHECK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const CROSS = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';

function stopEl(stop, n) {
  const d = document.createElement('button');
  d.type = 'button';
  d.setAttribute('aria-label', `Заказ №${stop.number}, ${stop.address}`);
  const next = stop.orderId === props.nextId;
  const base = 'display:flex;align-items:center;justify-content:center;border-radius:50%;font:700 14px Inter,sans-serif;padding:0;box-sizing:border-box;cursor:pointer;';
  if (stop.status === 'done') d.style.cssText = base + 'width:26px;height:26px;background:#15803D;border:3px solid #fff;';
  else if (stop.status === 'failed') d.style.cssText = base + 'width:26px;height:26px;background:#B91C1C;border:3px solid #fff;';
  else if (next) d.style.cssText = base + 'width:36px;height:36px;background:#1D4ED8;color:#fff;border:3px solid #fff;box-shadow:0 0 0 7px rgba(37,99,235,.2);';
  else d.style.cssText = base + 'width:30px;height:30px;background:#fff;color:#1D4ED8;border:3px solid #1D4ED8;';
  d.innerHTML = stop.status === 'done' ? CHECK : stop.status === 'failed' ? CROSS : String(n);
  d.addEventListener('click', (e) => { e.stopPropagation(); emit('select', stop.orderId); });
  return d;
}

function baseEl(label) {
  const d = document.createElement('div');
  d.setAttribute('aria-label', label);
  d.style.cssText = 'width:30px;height:30px;border-radius:8px;background:#0F172A;border:3px solid #fff;display:flex;align-items:center;justify-content:center;box-sizing:border-box;';
  d.innerHTML = HOUSE;
  return d;
}

function meEl() {
  const d = document.createElement('div');
  d.style.cssText = 'width:22px;height:22px;border-radius:50%;border:4px solid #fff;box-sizing:border-box;';
  return d;
}

function paintMe() {
  if (!me) return;
  const c = props.gps === 'off' || props.gps === 'weak' ? '#94A3B8' : '#1D4ED8';
  const e = me.getElement();
  e.style.background = c;
  e.style.boxShadow = `0 0 0 12px ${c === '#1D4ED8' ? 'rgba(37,99,235,.18)' : 'rgba(148,163,184,.25)'}`;
}

function draw() {
  if (!map || !ready) return;
  markers.forEach((m) => m.remove());
  markers = [];
  const pts = [];

  if (props.focus) {
    const d = document.createElement('div');
    d.style.cssText = 'width:30px;height:30px;border-radius:50%;background:#1D4ED8;border:3px solid #fff;color:#fff;font:700 14px Inter,sans-serif;display:flex;align-items:center;justify-content:center;box-sizing:border-box;box-shadow:0 0 0 7px rgba(37,99,235,.2)';
    if (props.focus.cancelled) d.style.background = '#94A3B8';
    d.textContent = props.focus.label ?? '';
    markers.push(new maplibregl.Marker({ element: d }).setLngLat([props.focus.lng, props.focus.lat]).addTo(map));
    map.jumpTo({ center: [props.focus.lng, props.focus.lat], zoom: 15.5 });
    return;
  }

  // Сервер отдаёт линию маршрута как [широта, долгота]; MapLibre ждёт [долгота, широта].
  const line = (props.showRoute ? props.shift?.route || [] : []).map((p) => [p[1], p[0]]);
  const src = map.getSource('route');
  const data = { type: 'Feature', geometry: { type: 'LineString', coordinates: line.length > 1 ? line : [] }, properties: {} };
  if (src) src.setData(data);

  const sh = props.shift;
  const bases = new Map();
  for (const ep of [sh?.start, sh?.end]) if (ep?.kind === 'base' && ep.lat != null) bases.set(ep.baseId, ep);
  for (const b of bases.values()) {
    markers.push(new maplibregl.Marker({ element: baseEl(b.label) }).setLngLat([b.lng, b.lat]).addTo(map));
    pts.push([b.lng, b.lat]);
  }
  props.stops.forEach((s, i) => {
    markers.push(new maplibregl.Marker({ element: stopEl(s, i + 1) }).setLngLat([s.lng, s.lat]).addTo(map));
    pts.push([s.lng, s.lat]);
  });
  for (const c of line) pts.push(c);

  if (props.position) {
    if (!me) me = new maplibregl.Marker({ element: meEl() });
    me.setLngLat([props.position.lng, props.position.lat]).addTo(map);
    paintMe();
    pts.push([props.position.lng, props.position.lat]);
  } else if (me) {
    me.remove();
    me = null;
  }

  if (!fitted && pts.length) {
    fitted = true;
    const b = pts.reduce((acc, p) => acc.extend(p), new maplibregl.LngLatBounds(pts[0], pts[0]));
    // Отступы под шапку и нижний лист заданы карте (setPadding): fitBounds
    // прибавляет к ним свои, поэтому здесь только небольшой запас.
    map.setPadding(props.padding);
    map.fitBounds(b, { padding: 24, maxZoom: 16, duration: 0 });
  }
}

/** Показать весь маршрут заново (кнопка «вписать»). */
function fit() {
  fitted = false;
  userMoved = false;
  draw();
}
defineExpose({ fit });

onMounted(async () => {
  const style = await mapStyle();
  if (!el.value) return;
  map = new maplibregl.Map({
    container: el.value,
    style,
    center: [55.1, 51.77],
    zoom: 12,
    attributionControl: false,
    interactive: props.interactive,
    pitchWithRotate: false,
    dragRotate: false,
    fadeDuration: 0
  });
  map.touchZoomRotate?.disableRotation();
  if (import.meta.env.DEV && !props.focus) window.__map = map;
  if (!props.focus) map.setPadding(props.padding);
  if (props.interactive && !props.focus) map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
  map.on('movestart', (e) => { if (e.originalEvent) userMoved = true; });
  map.on('load', () => {
    map.addSource('route', { type: 'geojson', data: { type: 'Feature', geometry: { type: 'LineString', coordinates: [] }, properties: {} } });
    map.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#FFFFFF', 'line-width': 9 } });
    map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#2563EB', 'line-width': 5 } });
    ready = true;
    draw();
  });
});

watch(() => [props.shift, props.stops, props.nextId, props.focus], draw, { deep: true });
watch(() => props.position, () => {
  if (!map || !ready) return;
  if (props.position && me) me.setLngLat([props.position.lng, props.position.lat]);
  else draw();
});
watch(() => props.gps, paintMe);
// Нижний лист меняет высоту (загрузка → смена): пока пользователь не трогал
// карту, маршрут вписывается заново под новые отступы.
watch(() => props.padding, () => {
  if (!map || props.focus) return;
  if (!userMoved && ready) { fitted = false; draw(); } else map.setPadding(props.padding);
}, { deep: true });

onBeforeUnmount(() => {
  map?.remove();
  map = null;
});
</script>
