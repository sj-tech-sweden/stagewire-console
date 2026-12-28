<template>
  <svg
    ref="svg" class="stage-view" :class="{ 'is-arranging': arranging }" :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="xMidYMid meet" role="group" aria-label="Fixtures on the stage, seen from the audience"
    @pointerdown="down" @pointermove="move" @pointerup="picking = moving = null" @pointercancel="picking = moving = null"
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
      <g v-for="t in trusses" :key="t.y">
        <path :d="`M${t.x} ${t.y - 9}H${W - t.x}M${t.x} ${t.y + 9}H${W - t.x}`" />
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
      v-for="f in marks" :key="f.id" class="mark" :class="{ 'is-picked': f.picked }" :transform="`translate(${f.x} ${f.y}) scale(${grow})`"
      :data-id="f.id" role="checkbox" tabindex="0" :aria-checked="f.picked" :aria-label="`${f.id} ${f.name}, ${f.percent} percent`"
      @keydown.space.prevent="run('select', { ids: [f.id] })" @keydown.enter.prevent="run('select', { ids: [f.id] })"
    >
      <rect :x="-72 / grow" y="-36" :width="144 / grow" :height="beside ? 72 : 112" fill="transparent" />
      <circle v-if="f.picked" r="37" class="mark__ring" />
      <rect v-if="f.kind === 'head'" x="-27" y="-27" width="54" height="54" rx="12" class="mark__body" />
      <circle v-else r="28" class="mark__body" />
      <circle r="17" :fill="f.colour" class="mark__lens" />
      <text class="mark__id" :class="{ beside }" :x="beside ? 43 : 0" :y="beside ? -3 : 54">{{ f.id }}</text>
      <text class="mark__level" :class="[`from-${f.source}`, { beside }]" :x="beside ? 43 : 0" :y="beside ? 20 : 79">{{ f.percent }}</text>
    </g>
  </svg>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue';
import { arranging, frame, pickedIds, rgb, run, state } from '../useConsole.js';

// Seen from the audience: 100 units to a metre, x to the right and height upwards.
// The picture takes the shape of the room it gets, so no fixture falls outside it.
const uid = useId(); // there may be more than one stage window
const W = 1200;
const size = ref({ width: 800, height: 480 });
const H = computed(() => Math.min(960, Math.max(480, (W * size.value.height) / size.value.width)));
const grow = computed(() => Math.max(1, Math.min(1.65, 620 / size.value.width))); // marks on a small screen
const beside = computed(() => H.value < 620); // numbers next to the fixture when the rows are close
const FLOOR = computed(() => H.value - (beside.value ? 40 : 45 + 35 * grow.value));
const tall = computed(() => (FLOOR.value - 20 - 30 * grow.value) / 5.8); // units to a metre of height
const X = (m) => W / 2 + m * 100;
const Y = (m) => FLOOR.value - m * tall.value;
const rad = Math.PI / 180;

const trusses = computed(() => {
  const heights = [...new Set(state.show.fixtures.filter((f) => f.pos[2] > 1).map((f) => f.pos[2]))];
  return heights.map((z) => {
    const y = Y(z);
    const x = z > 5 ? 240 : 80;
    let web = `M${x} ${y + 9}`;
    for (let at = x + 20, up = true; at <= W - x; at += 20, up = !up) web += `L${at} ${y + (up ? -9 : 9)}`;
    return { x, y, web };
  });
});

const beams = computed(() => state.show.fixtures.flatMap((f) => {
  const o = frame.value.out[f.id];
  const flicker = o.strobe > 0 && (performance.now() / 1000) * Math.min(o.strobe, 8) % 1 > 0.5;
  const level = flicker ? 0 : o.level / 100;
  if (level < 0.01) return [];
  const x = X(f.pos[0]);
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
    dx = -f.pos[0] * 0.05;
    length = 4.1 * tall.value;
  } else if (f.kind === 'par') length = 3.2 * tall.value;
  else {
    dx = -f.pos[0] * 0.1;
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
  return [{
    id: f.id, x, y, x2, y2, w2: half, colour: rgb(o), level: f.kind === 'front' ? level * 0.35 : level, fade: down ? 0.14 : 0, pool: down,
    points: [corner(x, y, 11), corner(x2, y2, half), corner(x2, y2, -half), corner(x, y, -11)].join(' '),
  }];
}));

const marks = computed(() => state.show.fixtures.map((f) => {
  const o = frame.value.out[f.id];
  return {
    ...f,
    x: X(f.pos[0]),
    y: Y(f.pos[2]),
    picked: pickedIds.value.has(f.id),
    percent: Math.round(o.level),
    colour: rgb(o, 0.12 + (0.88 * o.level) / 100),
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
// Where the pointer is on the picture
function place(event) {
  const at = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.value.getScreenCTM().inverse());
  return [at.x, at.y];
}

function down(event) {
  if (event.button) return;
  const id = under(event);
  if (!id) return;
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
  if (moving.value) {
    const { id, dx, dy, started } = moving.value;
    const [x, y] = place(event);
    moving.value.started = true;
    run('patchMove', { id, x: (x + dx - W / 2) / 100, z: (FLOOR.value - y - dy) / tall.value, quiet: started });
    return;
  }
  if (!picking.value) return;
  const id = under(event);
  if (!id || picking.value.seen.has(id)) return;
  picking.value.seen.add(id);
  run('select', { ids: [id], mode: picking.value.mode });
}
</script>
