<template>
  <svg
    ref="svg" class="stage-view" :class="{ 'is-arranging': arranging }" :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="xMidYMid meet" role="group" aria-label="Fixtures on the stage, seen from the audience"
    @pointerdown="down" @pointermove="move" @pointerup="up" @pointercancel="stop"
  >
    <defs>
      <linearGradient v-for="b in beams" :id="`${uid}-${b.id}`" :key="b.id" gradientUnits="userSpaceOnUse" :x1="b.x" :y1="b.y" :x2="b.x2" :y2="b.y2">
        <stop offset="0" :stop-color="b.colour" :stop-opacity="0.75 * b.level" />
        <stop offset="1" :stop-color="b.colour" :stop-opacity="b.fade * b.level" />
      </linearGradient>
      <radialGradient :id="`${uid}-floor`" cx="0.5" cy="0" r="0.9"><stop offset="0" stop-color="#26343c" /><stop offset="1" stop-color="#11181d" /></radialGradient>
    </defs>

    <path :d="`M150 ${FLOOR - 24}H${W - 150}L${W} ${H}H0Z`" :fill="`url(#${uid}-floor)`" />
    <g class="stage-view__truss">
      <g v-for="t in trusses" :key="t.id" :data-truss="t.id" :transform="t.at">
        <title v-if="arranging">{{ t.name }}</title>
        <rect v-if="arranging" class="grip" x="0" y="-22" :width="t.long" height="44" />
        <path :d="`M0-9H${t.long}M0 9H${t.long}`" />
        <path :d="t.web" class="web" />
      </g>
    </g>
    <path class="stage-view__singer" :transform="`translate(${W / 2} ${FLOOR + 26}) scale(${tall / 104})`" d="M0-172a14 14 0 1 1 0 28 14 14 0 0 1 0-28Zm-20 34h40q7 0 8 8l5 52-9 2-6-36-2 40 4 72H7L0-60-7 0h-13l4-72-2-40-6 36-9-2 5-52q1-8 8-8Z" />

    <g class="stage-view__beams">
      <template v-for="b in beams" :key="b.id">
        <ellipse v-if="b.pool" :cx="b.x2" :cy="b.y2" :rx="b.w2" :ry="b.w2 * 0.22" :fill="b.colour" :fill-opacity="0.42 * b.level" />
        <polygon :points="b.points" :fill="`url(#${uid}-${b.id})`" />
      </template>
    </g>

    <g
      v-for="f in marks" :key="f.id" class="mark" :class="{ 'is-picked': f.picked, 'is-caught': caught.includes(f.id) }" :transform="`translate(${f.x} ${f.y}) scale(${grow})`"
      :data-id="f.id" role="checkbox" tabindex="0" :aria-checked="f.picked" :aria-label="`${f.id} ${f.name}, ${f.percent} percent${f.parked ? ', parked' : ''}`"
      @keydown.space.prevent="run('select', { ids: [f.id] })" @keydown.enter.prevent="run('select', { ids: [f.id] })"
    >
      <rect :x="-72 / grow" y="-36" :width="144 / grow" :height="beside ? 72 : 112" fill="transparent" />
      <template v-if="f.bar">
        <rect v-if="f.picked" :x="-f.half - 8" :y="-f.bar.high - 8" :width="f.half * 2 + 16" :height="f.bar.high * 2 + 16" rx="9" class="mark__ring" />
        <rect :x="-f.half" :y="-f.bar.high" :width="f.half * 2" :height="f.bar.high * 2" rx="5" class="mark__body" />
      </template>
      <circle v-else-if="f.picked" r="37" class="mark__ring" />
      <rect v-if="f.kind === 'head'" x="-27" y="-27" width="54" height="54" rx="12" class="mark__body" />
      <circle v-else-if="!f.bar" r="28" class="mark__body" />
      <template v-if="f.dots"><rect v-for="(d, i) in f.dots" :key="i" :x="d.x" :y="d.y" :width="d.w" :height="d.h" :rx="f.bar ? 1.5 : d.w / 2" :fill="d.fill" /></template>
      <circle v-else r="17" :fill="f.colour" class="mark__lens" />
      <text class="mark__id" :class="{ beside }" :x="beside ? f.half + 9 : 0" :y="beside ? -3 : below(f)">{{ f.id }}</text>
      <text class="mark__level" :class="[`from-${f.source}`, { beside }]" :x="beside ? f.half + 9 : 0" :y="beside ? 20 : below(f) + 25">{{ f.percent }}</text>
      <g v-if="f.parked" class="mark__parked" :transform="`translate(${f.half - 8} ${-(f.bar?.high ?? 28)})`"><circle r="13" /><path d="M-4-7H4V-5H3V0L5 3V4H1V9L0 10L-1 9V4H-5V3L-3 0V-5H-4Z" /></g>
    </g>
    <rect v-if="box" class="stage-view__box" :x="Math.min(box.x, box.x2)" :y="Math.min(box.y, box.y2)" :width="Math.abs(box.x2 - box.x)" :height="Math.abs(box.y2 - box.y)" />
  </svg>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue';
import { arranging, frame, pickedIds, rgb, run, state } from '../useConsole.js';
import { gridOf, spotOf } from '../engine/cells.js';
import { parkedIn } from '../engine/park.js';
import { now } from '../link.js';

// Seen from the audience: x to the right and height upwards, as many metres as the stage is set to.
// The picture takes the shape of the room it gets, so no fixture falls outside it.
const uid = useId(); // there may be more than one stage window
const W = 1200;
const size = ref({ width: 800, height: 480 });
const H = computed(() => Math.min(960, Math.max(480, (W * size.value.height) / size.value.width)));
const stage = computed(() => state.show.stage);
const wide = computed(() => W / stage.value.width); // units to a metre sideways
const grow = computed(() => Math.max(1, Math.min(1.65, 620 / size.value.width)) * Math.min(1, Math.max(0.6, wide.value / 80))); // marks on a small screen, or a big stage
const beside = computed(() => H.value < 620); // numbers next to the fixture when the rows are close
const FLOOR = computed(() => H.value - (beside.value ? 40 : 45 + 35 * grow.value));
const tall = computed(() => (FLOOR.value - 20 - 30 * grow.value) / (stage.value.height - 0.7)); // units to a metre of height
const X = (m) => W / 2 + m * wide.value;
const Y = (m) => FLOOR.value - m * tall.value;
const rad = Math.PI / 180;

// Each is drawn lying down from its left end, and a tower is turned to stand on the floor
const trusses = computed(() => stage.value.trusses.map((t) => {
  const long = t.tower ? t.z * tall.value : t.length * wide.value;
  let web = 'M0 9';
  for (let at = 20, up = true; at <= long; at += 20, up = !up) web += `L${at} ${up ? -9 : 9}`;
  return { id: t.id, name: t.name, long, web, at: t.tower ? `translate(${X(t.x)} ${FLOOR.value}) rotate(-90)` : `translate(${X(t.x - t.length / 2)} ${Y(t.z)})` };
}));

const beams = computed(() => state.show.fixtures.map((f) => ({ ...f, bar: isBar(f) && shapeOf(f) })).flatMap((f) => {
  const o = frame.value.out[f.id];
  const flicker = o.strobe > 0 && now() * Math.min(o.strobe, 8) % 1 > 0.5;
  const lit = flicker ? 0 : 1;
  const parts = f.bar ? slices(f, o) : [{ ...o, off: 0, id: f.id }];
  return parts.flatMap((part) => (part.level * lit < 1 ? [] : [beam(f, part, o)]));
}));

const isBar = (f) => f.pixels > 1 && f.kind !== 'head';
const HALF = 56; // of a bar, in units of the mark
// The size of a bar or a matrix, and of one cell on it
function shapeOf(f) {
  const { cols, rows } = gridOf(f);
  if (rows === 1) return { cols, rows, w: (HALF * 2 - 8) / cols, h: 20, wide: HALF, high: 14 };
  const w = Math.min((HALF * 2 - 8) / cols, 60 / rows);
  return { cols, rows, w, h: w, wide: Math.max(14, (w * cols) / 2 + 4), high: (w * rows) / 2 + 4 };
}
const average = (list, key) => list.reduce((sum, one) => sum + one[key], 0) / list.length;

// At most eight beams for a bar, so a rig full of pixels still draws fast. A matrix has one for a column.
function slices(f, o) {
  const count = Math.min(8, f.bar.cols);
  const parts = Array.from({ length: count }, () => []);
  o.pixels.forEach((p, k) => parts[Math.floor((spotOf(f, k)[0] * count) / f.bar.cols)].push(p));
  return parts.map((some, i) => {
    const part = Object.fromEntries(['r', 'g', 'b', 'level'].map((key) => [key, average(some, key)]));
    return { ...part, id: `${f.id}-${i}`, off: ((i + 0.5) / count - 0.5) * 2 * f.bar.wide * grow.value };
  });
}

function beam(f, part, o) {
  const level = part.level / 100;
  const x = X(f.pos[0]) + part.off;
  const y = Y(f.pos[2]);
  // Where the beam goes on the picture, and how wide it is there
  let dx = 0;
  let dy = 1;
  let spread = 24;
  let length = 470;
  if (f.kind === 'head') {
    dx = Math.sin(o.tilt * rad) * Math.sin(o.pan * rad);
    dy = Math.cos(o.tilt * rad) + 0.16 * Math.abs(Math.sin(o.tilt * rad));
    spread = Math.max(5, o.zoom);
    length = dy > 0.4 ? (FLOOR.value + 14 - y) / dy : 620;
  } else if (f.kind === 'floor') {
    dy = -1;
    dx = f.bar ? 0 : (-f.pos[0] * 0.6) / stage.value.width;
    length = (f.bar ? 2 : 4.1) * tall.value;
    if (f.bar) spread = 9;
  } else if (f.bar) {
    length = 1.5 * tall.value;
    spread = 9;
  } else if (f.kind === 'par') length = 3.2 * tall.value;
  else {
    dx = (-f.pos[0] * 1.2) / stage.value.width;
    length = 5.4 * tall.value;
    spread = 40;
  }
  const x2 = x + dx * length;
  const y2 = y + dy * length;
  const half = Math.tan((spread / 2) * rad) * length + 14;
  const n = Math.hypot(dx, dy) || 1;
  const [nx, ny] = [-dy / n, dx / n];
  const corner = (px, py, w) => `${(px + nx * w).toFixed(1)},${(py + ny * w).toFixed(1)}`;
  const down = f.kind === 'head' && dy > 0.4;
  const from = f.bar ? 7 : 11;
  return {
    id: part.id, x, y, x2, y2, w2: half, colour: rgb(part), level: f.kind === 'front' ? level * 0.35 : level, fade: down ? 0.14 : 0, pool: down,
    points: [corner(x, y, from), corner(x2, y2, half), corner(x2, y2, -half), corner(x, y, -from)].join(' '),
  };
}

// Every pixel on its own: in a row on a bar, in rings on a moving head
function dotsOf(f, pixels) {
  const fill = (p) => rgb(p, 0.12 + (0.88 * p.level) / 100);
  if (isBar(f)) {
    const { cols, rows, w, h } = shapeOf(f);
    return pixels.map((p, k) => {
      const [col, row] = spotOf(f, k);
      return { x: (col - cols / 2) * w + w * 0.06, y: (row - rows / 2) * h + h * 0.06, w: w * 0.88, h: h * 0.88, fill: fill(p) };
    });
  }
  const n = pixels.length;
  const w = Math.min(15, 34 / Math.sqrt(n));
  return pixels.map((p, i) => {
    const [r, a] = [21 * Math.sqrt((i + 0.5) / n) - 1, i * 2.39996];
    return { x: r * Math.cos(a) - w / 2, y: r * Math.sin(a) - w / 2, w, h: w, fill: fill(p) };
  });
}

const below = (f) => Math.max(54, (f.bar?.high ?? 0) + 26); // where the number goes

const marks = computed(() => state.show.fixtures.map((f) => {
  const o = frame.value.out[f.id];
  return {
    ...f,
    bar: isBar(f) && shapeOf(f),
    half: isBar(f) ? shapeOf(f).wide : 34,
    dots: o.pixels && dotsOf(f, o.pixels),
    x: X(f.pos[0]),
    y: Y(f.pos[2]),
    picked: pickedIds.value.has(f.id),
    percent: Math.round(o.level),
    colour: rgb(o, 0.12 + (0.88 * o.level) / 100),
    parked: !!parkedIn(state.show)[f.id],
    source: frame.value.source[f.id].dim ?? 'default',
  };
}));

// Tap to pick, or swipe over several. The first one decides if the swipe adds or takes away.
const svg = ref(null);
const picking = ref(null);
const watcher = new ResizeObserver(([entry]) => {
  const { width, height } = entry.contentRect;
  if (width && height) size.value = { width, height };
});
onMounted(() => watcher.observe(svg.value));
onBeforeUnmount(() => watcher.disconnect());
const under = (event) => Number(document.elementFromPoint(event.clientX, event.clientY)?.closest?.('.mark')?.dataset.id) || null;

const moving = ref(null);
// A box that is dragged from an empty place. It picks what is in it, in the direction of the drag, and lets
// go of it when all of that was picked already.
const box = ref(null);
const caught = computed(() => {
  if (!box.value) return [];
  const { x, y, x2, y2 } = box.value;
  const inside = (v, a, b) => v >= Math.min(a, b) && v <= Math.max(a, b);
  const [right, down_] = [x2 < x ? -1 : 1, y2 < y ? -1 : 1];
  return marks.value.filter((f) => inside(f.x, x, x2) && inside(f.y, y, y2)).sort((a, b) => (a.x - b.x) * right || (a.y - b.y) * down_ || a.id - b.id).map((f) => f.id);
});
let finger = null; // the one that draws, drags or picks
function stop({ pointerId }) {
  if (finger !== pointerId) return false;
  finger = picking.value = moving.value = box.value = null;
  return true;
}
function up(event) {
  const ids = caught.value;
  if (!stop(event)) return;
  if (ids.length) run('select', { ids });
}
// Where the pointer is on the picture
function place(event) {
  const at = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.value.getScreenCTM().inverse());
  return [at.x, at.y];
}

function down(event) {
  if (event.button) return;
  const id = under(event);
  if (finger !== null) { // another finger, which can still tap a fixture
    event.preventDefault();
    if (id && !arranging.value) run('select', { ids: [id], mode: pickedIds.value.has(id) ? 'remove' : 'add' });
    return;
  }
  if (id || !arranging.value || event.target.closest?.('[data-truss]')) finger = event.pointerId;
  const truss = arranging.value && !id && stage.value.trusses.find((t) => t.id === Number(event.target.closest?.('[data-truss]')?.dataset.truss));
  if (truss) {
    event.preventDefault();
    svg.value.setPointerCapture(event.pointerId);
    const [x, y] = place(event);
    moving.value = { truss: truss.id, dx: X(truss.x) - x, dy: Y(truss.z) - y, tower: truss.tower, started: false };
    return;
  }
  if (!id) {
    if (arranging.value) return;
    event.preventDefault();
    svg.value.setPointerCapture(event.pointerId);
    const [x, y] = place(event);
    box.value = { x, y, x2: x, y2: y };
    return;
  }
  event.preventDefault();
  svg.value.setPointerCapture(event.pointerId);
  if (arranging.value) {
    const [x, y] = place(event);
    const [fx, , fz] = state.show.fixtures.find((f) => f.id === id).pos;
    moving.value = { id, dx: X(fx) - x, dy: Y(fz) - y, started: false };
    return;
  }
  picking.value = { mode: pickedIds.value.has(id) ? 'remove' : 'add', seen: new Set([id]) };
  run('select', { ids: [id], mode: picking.value.mode });
}
function move(event) {
  if (event.pointerId !== finger) return;
  if (box.value) {
    const [x2, y2] = place(event);
    Object.assign(box.value, { x2, y2 });
    return;
  }
  if (moving.value) {
    const { id, truss, tower, dx, dy, started } = moving.value;
    const [x, y] = place(event);
    moving.value.started = true;
    const to = { x: (x + dx - W / 2) / wide.value, z: (FLOOR.value - y - dy) / tall.value, quiet: started };
    if (truss) run('truss', { id: truss, x: to.x, quiet: started, ...(tower ? {} : { z: to.z }) });
    else run('patchMove', { id, ...to });
    return;
  }
  if (!picking.value) return;
  const id = under(event);
  if (!id || picking.value.seen.has(id)) return;
  picking.value.seen.add(id);
  run('select', { ids: [id], mode: picking.value.mode });
}
</script>
