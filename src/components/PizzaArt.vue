<script setup lang="ts">
import { computed, useId } from 'vue'

const props = defineProps<{
  halfA: string | null
  halfB: string | null
  cancelled?: boolean
  seed: string
}>()

interface Blob {
  cx: number
  cy: number
  rx: number
  ry: number
  rot: number
  fill: string
  opacity: number
}
interface Pepperoni {
  cx: number
  cy: number
  r: number
  rot: number
}
interface Mushroom {
  cx: number
  cy: number
  rot: number
  scale: number
}
interface Basil {
  cx: number
  cy: number
  rot: number
  scale: number
}
interface Ham {
  x: number
  y: number
  w: number
  h: number
  rot: number
}
interface Pineapple {
  cx: number
  cy: number
  rot: number
  size: number
}
interface Chicken {
  cx: number
  cy: number
  rot: number
  scale: number
}
interface Onion {
  cx: number
  cy: number
  rot: number
}
interface GroupArt {
  key: string
  side: 'whole' | 'left' | 'right'
  sauce: string
  blobs: Blob[]
  pepperoni: Pepperoni[]
  mushrooms: Mushroom[]
  basils: Basil[]
  hams: Ham[]
  pineapples: Pineapple[]
  chickens: Chicken[]
  onions: Onion[]
}

const uniqueId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
const leftClip = `pizza-left-${uniqueId}`
const rightClip = `pizza-right-${uniqueId}`
const artClip = `pizza-round-${uniqueId}`

function hashString(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pointInHalf(
  rng: () => number,
  side: 'whole' | 'left' | 'right',
  maxRadius: number,
): { x: number; y: number } {
  const angle =
    side === 'whole'
      ? rng() * Math.PI * 2
      : side === 'right'
        ? -Math.PI / 2 + rng() * Math.PI
        : Math.PI / 2 + rng() * Math.PI
  const radius = Math.sqrt(rng()) * maxRadius
  return {
    x: Math.round((100 + Math.cos(angle) * radius) * 10) / 10,
    y: Math.round((100 + Math.sin(angle) * radius) * 10) / 10,
  }
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}

const sauceByFlavor: Record<string, string> = {
  margherita: '#B33A2B',
  pepperoni: '#B33A2B',
  mushroom: '#B33A2B',
  four_cheese: '#EFE3C8',
  bbq_chicken: '#7A3B1E',
  hawaiian: '#B33A2B',
}

const cheeseTones = ['#F2CE6B', '#E9B65A', '#FFF1C9', '#E8D7A8']

function buildGroup(
  flavor: string,
  side: 'whole' | 'left' | 'right',
  seedText: string,
): GroupArt {
  const rng = mulberry32(hashString(seedText))
  const group: GroupArt = {
    key: `${flavor}-${side}`,
    side,
    sauce: sauceByFlavor[flavor] ?? '#B33A2B',
    blobs: [],
    pepperoni: [],
    mushrooms: [],
    basils: [],
    hams: [],
    pineapples: [],
    chickens: [],
    onions: [],
  }

  const addCheeseBlobs = (count: number, palette: string[]) => {
    for (let i = 0; i < count; i += 1) {
      const point = pointInHalf(rng, side, 67)
      group.blobs.push({
        cx: point.x,
        cy: point.y,
        rx: round(11 + rng() * 8),
        ry: round(7 + rng() * 5),
        rot: round(rng() * 180),
        fill: palette[i % palette.length] ?? '#F2CE6B',
        opacity: 0.86,
      })
    }
  }

  const addPepperoni = (count: number) => {
    for (let i = 0; i < count; i += 1) {
      const point = pointInHalf(rng, side, 65)
      group.pepperoni.push({
        cx: point.x,
        cy: point.y,
        r: round(5.5 + rng() * 1.4),
        rot: round(rng() * 360),
      })
    }
  }

  const addMushrooms = (count: number) => {
    for (let i = 0; i < count; i += 1) {
      const point = pointInHalf(rng, side, 65)
      group.mushrooms.push({
        cx: point.x,
        cy: point.y,
        rot: round(rng() * 360),
        scale: round(0.85 + rng() * 0.3),
      })
    }
  }

  const addBasils = (count: number) => {
    for (let i = 0; i < count; i += 1) {
      const point = pointInHalf(rng, side, 64)
      group.basils.push({
        cx: point.x,
        cy: point.y,
        rot: round(rng() * 360),
        scale: round(0.9 + rng() * 0.25),
      })
    }
  }

  const addHams = (count: number) => {
    for (let i = 0; i < count; i += 1) {
      const point = pointInHalf(rng, side, 62)
      group.hams.push({
        x: round(point.x - 7),
        y: round(point.y - 4),
        w: round(12 + rng() * 4),
        h: round(8 + rng() * 2),
        rot: round(rng() * 180),
      })
    }
  }

  const addPineapples = (count: number) => {
    for (let i = 0; i < count; i += 1) {
      const point = pointInHalf(rng, side, 62)
      group.pineapples.push({
        cx: point.x,
        cy: point.y,
        rot: round(rng() * 360),
        size: round(6 + rng() * 2),
      })
    }
  }

  const addChickens = (count: number) => {
    for (let i = 0; i < count; i += 1) {
      const point = pointInHalf(rng, side, 63)
      group.chickens.push({
        cx: point.x,
        cy: point.y,
        rot: round(rng() * 360),
        scale: round(0.85 + rng() * 0.3),
      })
    }
  }

  const addOnions = (count: number) => {
    for (let i = 0; i < count; i += 1) {
      const point = pointInHalf(rng, side, 62)
      group.onions.push({
        cx: point.x,
        cy: point.y,
        rot: round(rng() * 360),
      })
    }
  }

  switch (flavor) {
    case 'four_cheese':
      addCheeseBlobs(4, cheeseTones)
      break
    case 'pepperoni':
      addCheeseBlobs(4, ['#F2CE6B'])
      addPepperoni(side === 'whole' ? 9 : 5)
      break
    case 'mushroom':
      addCheeseBlobs(4, ['#F2CE6B'])
      addMushrooms(side === 'whole' ? 8 : 4)
      addBasils(1)
      break
    case 'bbq_chicken':
      addCheeseBlobs(4, ['#F2CE6B', '#E9B65A'])
      addChickens(side === 'whole' ? 8 : 4)
      addOnions(side === 'whole' ? 5 : 3)
      break
    case 'hawaiian':
      addCheeseBlobs(4, ['#F2CE6B'])
      addHams(side === 'whole' ? 6 : 3)
      addPineapples(side === 'whole' ? 6 : 3)
      break
    case 'margherita':
    default:
      addCheeseBlobs(4, ['#F2CE6B'])
      for (let i = 0; i < (side === 'whole' ? 4 : 2); i += 1) {
        const point = pointInHalf(rng, side, 62)
        group.blobs.push({
          cx: point.x,
          cy: point.y,
          rx: round(8 + rng() * 3),
          ry: round(6 + rng() * 2),
          rot: round(rng() * 180),
          fill: '#FFF8E7',
          opacity: 0.95,
        })
      }
      addBasils(side === 'whole' ? 4 : 2)
      break
  }

  return group
}

const isWhole = computed(
  () => props.halfA !== null && props.halfA === props.halfB,
)
const hasBothHalves = computed(() => props.halfA !== null && props.halfB !== null)

const groups = computed<GroupArt[]>(() => {
  const a = props.halfA
  const b = props.halfB
  if (a !== null && isWhole.value) {
    return [buildGroup(a, 'whole', `${props.seed}:${a}`)]
  }
  // Seed зависит только от pizzaId + halfFlavor: смена одной половины не двигает топпинги соседней.
  const result: GroupArt[] = []
  if (a !== null) result.push(buildGroup(a, 'left', `${props.seed}:${a}`))
  if (b !== null) result.push(buildGroup(b, 'right', `${props.seed}:${b}`))
  return result
})

function clipFor(side: GroupArt['side']): string {
  if (side === 'left') return `url(#${leftClip})`
  if (side === 'right') return `url(#${rightClip})`
  return `url(#${artClip})`
}

const sliceAngles = [-90, -45, 0, 45, 90, 135, 180, 225]
</script>

<template>
  <svg
    class="pizza-art"
    viewBox="0 0 200 200"
    role="img"
    aria-hidden="true"
    focusable="false"
  >
    <defs>
      <clipPath :id="artClip">
        <circle cx="100" cy="100" r="82" />
      </clipPath>
      <clipPath :id="leftClip">
        <!-- перекрытие по x=100, чтобы не было щели -->
        <rect x="0" y="0" width="101" height="200" />
      </clipPath>
      <clipPath :id="rightClip">
        <rect x="99" y="0" width="101" height="200" />
      </clipPath>
    </defs>

    <g :class="{ 'pizza-art--cancelled': cancelled }">
      <!-- корж -->
      <circle cx="100" cy="100" r="95" fill="#C98A4B" />
      <circle cx="100" cy="100" r="82" fill="#E3B36E" />

      <!-- половины / целая отрисовка; общий круглый clip не даёт топпингам вылезти на корж -->
      <g :clip-path="`url(#${artClip})`">
      <g v-for="group in groups" :key="group.key" :clip-path="clipFor(group.side)">
        <circle cx="100" cy="100" r="78" :fill="group.sauce" />

        <!-- сырные блобы -->
        <ellipse
          v-for="(blob, index) in group.blobs"
          :key="`blob-${index}`"
          :cx="blob.cx"
          :cy="blob.cy"
          :rx="blob.rx"
          :ry="blob.ry"
          :fill="blob.fill"
          :opacity="blob.opacity"
          :transform="`rotate(${blob.rot} ${blob.cx} ${blob.cy})`"
        />

        <!-- пепперони -->
        <g
          v-for="(item, index) in group.pepperoni"
          :key="`pep-${index}`"
          :transform="`rotate(${item.rot} ${item.cx} ${item.cy})`"
        >
          <circle :cx="item.cx" :cy="item.cy" :r="item.r" fill="#8F1D1D" stroke="#6E1515" stroke-width="0.7" />
          <circle :cx="item.cx - item.r * 0.35" :cy="item.cy - item.r * 0.2" r="0.9" fill="#D4624C" />
          <circle :cx="item.cx + item.r * 0.25" :cy="item.cy + item.r * 0.3" r="0.8" fill="#D4624C" />
          <circle :cx="item.cx + item.r * 0.1" :cy="item.cy - item.r * 0.4" r="0.7" fill="#D4624C" />
        </g>

        <!-- грибы: шляпка + ножка -->
        <g
          v-for="(item, index) in group.mushrooms"
          :key="`mush-${index}`"
          :transform="`translate(${item.cx} ${item.cy}) rotate(${item.rot}) scale(${item.scale})`"
        >
          <rect x="-2.1" y="-1" width="4.2" height="9" rx="1.4" fill="#CBB38E" />
          <path d="M -8 1 Q 0 -10 8 1 Q 0 4 -8 1 Z" fill="#E8D3B0" stroke="#BFA57D" stroke-width="0.6" />
          <circle cx="-2.4" cy="-1" r="0.9" fill="#BFA57D" />
          <circle cx="2.1" cy="-2.2" r="0.8" fill="#BFA57D" />
        </g>

        <!-- базилик -->
        <g
          v-for="(item, index) in group.basils"
          :key="`basil-${index}`"
          :transform="`translate(${item.cx} ${item.cy}) rotate(${item.rot}) scale(${item.scale})`"
        >
          <path d="M 0 -8 Q 7 0 0 8 Q -7 0 0 -8 Z" fill="#3E7B3A" stroke="#2B5828" stroke-width="0.5" />
          <line x1="0" y1="-6" x2="0" y2="6" stroke="#2B5828" stroke-width="0.6" />
        </g>

        <!-- ветчина -->
        <g
          v-for="(item, index) in group.hams"
          :key="`ham-${index}`"
          :transform="`rotate(${item.rot} ${item.x + item.w / 2} ${item.y + item.h / 2})`"
        >
          <rect
            :x="item.x"
            :y="item.y"
            :width="item.w"
            :height="item.h"
            rx="2"
            fill="#E58A9A"
            stroke="#C96E7F"
            stroke-width="0.6"
          />
          <line
            :x1="item.x + 2"
            :y1="item.y + item.h / 2"
            :x2="item.x + item.w - 2"
            :y2="item.y + item.h / 2"
            stroke="#F5B8C2"
            stroke-width="1"
          />
        </g>

        <!-- ананас -->
        <g
          v-for="(item, index) in group.pineapples"
          :key="`pine-${index}`"
          :transform="`translate(${item.cx} ${item.cy}) rotate(${item.rot})`"
        >
          <polygon
            :points="`0,${-item.size} ${item.size},${item.size * 0.75} ${-item.size},${item.size * 0.75}`"
            fill="#F3C63F"
            stroke="#C79A1D"
            stroke-width="0.6"
          />
          <line x1="0" :y1="-item.size * 0.4" x2="0" :y2="item.size * 0.5" stroke="#C79A1D" stroke-width="0.5" />
        </g>

        <!-- курица -->
        <g
          v-for="(item, index) in group.chickens"
          :key="`chick-${index}`"
          :transform="`translate(${item.cx} ${item.cy}) rotate(${item.rot}) scale(${item.scale})`"
        >
          <rect x="-7" y="-4" width="14" height="8" rx="3" fill="#D9A066" stroke="#B57F49" stroke-width="0.6" />
          <line x1="-4" y1="-1.2" x2="4" y2="-1.2" stroke="#B57F49" stroke-width="0.7" />
          <line x1="-4" y1="1.6" x2="3" y2="1.6" stroke="#B57F49" stroke-width="0.7" />
        </g>

        <!-- красный лук дугами -->
        <g
          v-for="(item, index) in group.onions"
          :key="`onion-${index}`"
          :transform="`translate(${item.cx} ${item.cy}) rotate(${item.rot})`"
        >
          <path d="M -7 3 Q 0 -7 7 3" fill="none" stroke="#A33B6B" stroke-width="1.7" stroke-linecap="round" />
          <path d="M -4 4 Q 0 -2 4 4" fill="none" stroke="#C15A88" stroke-width="1.1" stroke-linecap="round" />
        </g>
      </g>
      </g>

      <!-- одиночная половина: вторая половина пустая (без соуса/топпингов) -->
      <g v-if="hasBothHalves && !isWhole">
        <line
          x1="100"
          y1="18"
          x2="100"
          y2="182"
          stroke="rgba(0, 0, 0, .22)"
          stroke-width="1.4"
        />
      </g>
      <text
        v-if="!hasBothHalves"
        x="150"
        y="104"
        text-anchor="middle"
        font-size="10"
        fill="rgba(36, 27, 18, 0.55)"
      >
        пусто
      </text>

      <!-- линии нарезки: 8 радиальных -->
      <line
        v-for="angle in sliceAngles"
        :key="`cut-${angle}`"
        x1="100"
        y1="100"
        :x2="100 + Math.cos((angle * Math.PI) / 180) * 92"
        :y2="100 + Math.sin((angle * Math.PI) / 180) * 92"
        stroke="rgba(0, 0, 0, .15)"
        stroke-width="1.2"
      />
      <circle cx="100" cy="100" r="3" fill="rgba(0, 0, 0, .12)" />
    </g>
  </svg>
</template>

<style scoped>
.pizza-art {
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
  user-select: none;
}
.pizza-art--cancelled {
  filter: grayscale(0.7) opacity(0.6);
}
</style>
