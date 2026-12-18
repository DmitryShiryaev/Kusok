<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  MIN_SLICES_TO_ORDER,
  SLICES_PER_PIZZA,
  baseSliceKopecks,
  getMenuPizza,
  occupiedCount,
  pizzaLabel,
  pizzaTotalKopecks,
  sliceFlavorId,
  sliceState,
} from '../core/menu'
import { formatKopecks } from '../core/format'
import type { AppState, MoneyBreakdown, Pizza, SliceState } from '../core/types'
import PizzaArt from './PizzaArt.vue'
import SliceSeat from './SliceSeat.vue'

const props = defineProps<{
  pizza: Pizza
  state: AppState
  money: MoneyBreakdown
  isHost: boolean
}>()

const emit = defineEmits<{
  (event: 'release', payload: { claimId: string }): void
  (event: 'cancel-pizza', pizzaId: string): void
}>()

const confirmCancel = ref(false)

const isOpen = computed(() => props.state.gathering.status === 'OPEN')
const occupied = computed(() => occupiedCount(props.pizza))
const isReady = computed(
  () => props.pizza.status === 'ACTIVE' && occupied.value >= MIN_SLICES_TO_ORDER,
)
const hasBothHalves = computed(() => props.pizza.halfA !== null && props.pizza.halfB !== null)
const isWhole = computed(
  () => props.pizza.halfA !== null && props.pizza.halfA === props.pizza.halfB,
)
const isSingleHalf = computed(() => !hasBothHalves.value)
const totalKopecks = computed(() => pizzaTotalKopecks(props.pizza))
const label = computed(() => pizzaLabel(props.pizza))

const pizzaStatus = computed<'COLLECTING' | 'READY' | 'ORDERED' | 'CANCELLED'>(() => {
  if (props.pizza.status === 'ORDERED') return 'ORDERED'
  if (props.pizza.status === 'CANCELLED') return 'CANCELLED'
  return isReady.value ? 'READY' : 'COLLECTING'
})

const statusBadge = computed(() => {
  switch (pizzaStatus.value) {
    case 'ORDERED':
      return 'В заказе'
    case 'CANCELLED':
      if (props.pizza.cancelReason === 'underfilled') return 'Не набралась'
      if (props.pizza.cancelReason === 'no_order') return 'Заказ не состоялся'
      return 'Отменена'
    case 'READY':
      return 'Набрана'
    default:
      return 'Сбор'
  }
})

const remainingText = computed(() => {
  if (!isOpen.value) return 'сбор закрыт'
  const leftMs = Math.max(0, props.state.gathering.deadline - props.state.now)
  if (leftMs <= 0) return 'дедлайн наступил'
  const totalMinutes = Math.ceil(leftMs / 60000)
  if (totalMinutes >= 60) {
    const hours = Math.floor(totalMinutes / 60)
    const minutes = totalMinutes % 60
    return minutes > 0 ? `осталось ${hours} ч ${minutes} мин` : `осталось ${hours} ч`
  }
  return `осталось ${totalMinutes} мин`
})

const occupancyMeta = computed(() => {
  if (pizzaStatus.value === 'CANCELLED') return `${occupied.value}/8 · не в заказе`
  if (pizzaStatus.value === 'ORDERED') return `${occupied.value}/8 · заказ отправлен`
  if (isReady.value) return `${occupied.value}/8 · набрана`
  if (isSingleHalf.value) return `${occupied.value}/8 · одиночная половина`
  return `${occupied.value}/8 · до порога ${MIN_SLICES_TO_ORDER}`
})

const metaHint = computed(() => {
  if (!isOpen.value) return 'Сбор закрыт — изменения недоступны'
  if (pizzaStatus.value === 'COLLECTING') {
    if (isSingleHalf.value) {
      return 'Одиночная половина без пары: при закрытии не наберёт 6 и будет отменена; другой вкус может собрать пару при пересборке'
    }
    const need = MIN_SLICES_TO_ORDER - occupied.value
    return `Пицце не хватает ${Math.max(0, need)} кусков до порога 6`
  }
  if (pizzaStatus.value === 'READY') return 'Пицца попадёт в заказ при закрытии'
  return ''
})

function flavorName(flavorId: string | null): string {
  if (!flavorId) return 'пустая половина'
  return getMenuPizza(flavorId)?.name ?? flavorId
}

function isVegetarian(flavorId: string | null): boolean {
  if (!flavorId) return false
  return Boolean(getMenuPizza(flavorId)?.vegetarian)
}

const bothVegetarian = computed(
  () =>
    hasBothHalves.value &&
    isVegetarian(props.pizza.halfA) &&
    isVegetarian(props.pizza.halfB),
)

function sliceLabelForIndex(index: number): string {
  return flavorName(sliceFlavorId(props.pizza, index))
}

const seatPositions = computed(() => {
  const center = 95
  const radius = 60
  return Array.from({ length: SLICES_PER_PIZZA }, (_, index) => {
    const angle = ((-90 + 22.5 + index * 45) * Math.PI) / 180
    return {
      x: center + radius * Math.cos(angle),
      y: center + radius * Math.sin(angle),
    }
  })
})

function ownerFor(index: number) {
  const ownerId = props.pizza.slices[index]?.ownerId
  if (!ownerId) return null
  const person = props.state.participants.find((participant) => participant.id === ownerId)
  if (!person) return null
  return { id: person.id, name: person.name, color: person.color }
}

function claimIdFor(index: number): string | null {
  return props.pizza.slices[index]?.claimId ?? null
}

function stateFor(index: number): SliceState {
  return sliceState(props.pizza, index)
}

const seatsDisabled = computed(
  () => props.pizza.status !== 'ACTIVE' || props.state.gathering.status !== 'OPEN',
)

function seatDisabled(index: number): boolean {
  if (seatsDisabled.value) return true
  const slice = props.pizza.slices[index]
  if (!slice?.claimId) return true
  const state = stateFor(index)
  const owner = ownerFor(index)
  // Свободные куски занимаются через меню вкусов; на доске кликабелен только свой кусок (освободить).
  return !(state === 'CLAIMED' && owner?.id === props.state.actorId)
}

const movedClaimIds = computed(() => new Set(props.state.gathering.movedClaimIds))

function isHighlighted(index: number): boolean {
  const claimId = claimIdFor(index)
  return Boolean(claimId && movedClaimIds.value.has(claimId))
}

const pizzaMoney = computed(() => props.money.pizzas[props.pizza.id] ?? null)

function effectiveSliceText(flavorId: string): string {
  const info = pizzaMoney.value
  if (info) {
    const charges = info.sliceCharges.filter((charge) => charge.flavorId === flavorId)
    if (charges.length > 0) {
      const values = [...new Set(charges.map((charge) => charge.chargedKopecks))].sort(
        (a, b) => a - b,
      )
      if (values.length === 1) return formatKopecks(values[0] ?? 0)
      const min = values[0] ?? 0
      const max = values[values.length - 1] ?? 0
      return `${formatKopecks(min)}–${formatKopecks(max)}`
    }
  }
  return `${formatKopecks(baseSliceKopecks(flavorId))} (база)`
}

const uniqueFlavors = computed<string[]>(() => {
  const list: string[] = []
  if (props.pizza.halfA) list.push(props.pizza.halfA)
  if (props.pizza.halfB && props.pizza.halfB !== props.pizza.halfA) {
    list.push(props.pizza.halfB)
  }
  return list
})

const ringRadius = 96
const ringCircumference = 2 * Math.PI * ringRadius
const ringDash = computed(() => {
  const share = Math.min(1, occupied.value / SLICES_PER_PIZZA)
  return `${(share * ringCircumference).toFixed(2)} ${ringCircumference.toFixed(2)}`
})
const thresholdPoint = computed(() => {
  const angle = ((-90 + (MIN_SLICES_TO_ORDER / SLICES_PER_PIZZA) * 360) * Math.PI) / 180
  return {
    x: 100 + ringRadius * Math.cos(angle),
    y: 100 + ringRadius * Math.sin(angle),
  }
})

function askCancel() {
  confirmCancel.value = true
}

function doCancel() {
  confirmCancel.value = false
  emit('cancel-pizza', props.pizza.id)
}
</script>

<template>
  <article
    class="pizza-card"
    :class="[`pizza-card--${pizzaStatus.toLowerCase()}`, { 'pizza-card--whole': isWhole }]"
    :data-pizza-id="pizza.id"
  >
    <header class="pizza-card__head">
      <div>
        <h3 class="pizza-card__title">
          <span class="pizza-card__number">#{{ Number(pizza.id.replace(/\D/g, '')) || pizza.id }}</span>
          {{ label }}
        </h3>
        <div class="pizza-card__flavor-row">
          <template v-if="isWhole">
            <span class="flavor-chip">
              {{ flavorName(pizza.halfA) }}
              <svg
                v-if="isVegetarian(pizza.halfA)"
                class="leaf-icon"
                viewBox="0 0 24 24"
                role="img"
                aria-label="Вегетарианская"
              >
                <path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14Z" fill="#3e7b3a" />
                <path d="M5 19c3-5 7-8 12-10" fill="none" stroke="#e9f5e5" stroke-width="1.6" />
              </svg>
            </span>
          </template>
          <template v-else-if="isSingleHalf">
            <span class="flavor-chip">
              Левая: {{ flavorName(pizza.halfA) }}
              <svg
                v-if="isVegetarian(pizza.halfA)"
                class="leaf-icon"
                viewBox="0 0 24 24"
                role="img"
                aria-label="Вегетарианская половина"
              >
                <path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14Z" fill="#3e7b3a" />
                <path d="M5 19c3-5 7-8 12-10" fill="none" stroke="#e9f5e5" stroke-width="1.6" />
              </svg>
            </span>
            <span class="flavor-chip flavor-chip--empty">Правая: пустая половина</span>
          </template>
          <template v-else>
            <span class="flavor-chip">
              Левая: {{ flavorName(pizza.halfA) }}
              <svg
                v-if="isVegetarian(pizza.halfA)"
                class="leaf-icon"
                viewBox="0 0 24 24"
                role="img"
                aria-label="Вегетарианская половина"
              >
                <path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14Z" fill="#3e7b3a" />
                <path d="M5 19c3-5 7-8 12-10" fill="none" stroke="#e9f5e5" stroke-width="1.6" />
              </svg>
            </span>
            <span class="flavor-chip">
              Правая: {{ flavorName(pizza.halfB) }}
              <svg
                v-if="isVegetarian(pizza.halfB)"
                class="leaf-icon"
                viewBox="0 0 24 24"
                role="img"
                aria-label="Вегетарианская половина"
              >
                <path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14Z" fill="#3e7b3a" />
                <path d="M5 19c3-5 7-8 12-10" fill="none" stroke="#e9f5e5" stroke-width="1.6" />
              </svg>
            </span>
          </template>
          <span
            v-if="bothVegetarian"
            class="veg-card-badge"
            title="Обе половины вегетарианские"
          >
            <svg class="leaf-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14Z" fill="#3e7b3a" />
              <path d="M5 19c3-5 7-8 12-10" fill="none" stroke="#e9f5e5" stroke-width="1.6" />
            </svg>
            вегетарианская
          </span>
        </div>
      </div>
      <span class="pizza-status" :class="`pizza-status--${pizzaStatus.toLowerCase()}`">
        {{ statusBadge }}
      </span>
    </header>

    <div class="pizza-stage">
      <div class="pizza-box">
        <PizzaArt
          :half-a="pizza.halfA"
          :half-b="pizza.halfB"
          :cancelled="pizza.status === 'CANCELLED'"
          :seed="pizza.id"
        />
        <svg class="progress-ring" viewBox="0 0 200 200" aria-hidden="true">
          <circle
            cx="100"
            cy="100"
            :r="ringRadius"
            fill="none"
            stroke="rgba(31, 26, 23, 0.16)"
            stroke-width="2.4"
          />
          <circle
            cx="100"
            cy="100"
            :r="ringRadius"
            fill="none"
            :stroke="
              pizzaStatus === 'CANCELLED'
                ? '#9a9188'
                : pizzaStatus === 'READY' || pizzaStatus === 'ORDERED'
                  ? '#2e8049'
                  : '#c9851b'
            "
            stroke-width="3.2"
            stroke-linecap="round"
            :stroke-dasharray="ringDash"
            transform="rotate(-90 100 100)"
          />
          <circle
            :cx="thresholdPoint.x"
            :cy="thresholdPoint.y"
            r="3.2"
            fill="#1f1a17"
            stroke="#fff"
            stroke-width="1"
          />
        </svg>
        <div class="seats-layer">
          <SliceSeat
            v-for="index in SLICES_PER_PIZZA"
            :key="`${pizza.id}:${index - 1}`"
            :claim-id="claimIdFor(index - 1)"
            :slice-number="index"
            :state="stateFor(index - 1)"
            :owner="ownerFor(index - 1)"
            :flavor-name="sliceLabelForIndex(index - 1)"
            :pizza-name="label"
            :is-own="ownerFor(index - 1)?.id === state.actorId"
            :disabled="seatDisabled(index - 1)"
            :highlighted="isHighlighted(index - 1)"
            :x="seatPositions[index - 1]?.x ?? 95"
            :y="seatPositions[index - 1]?.y ?? 95"
            @release="emit('release', { claimId: $event })"
          />
        </div>
      </div>
    </div>

    <div class="pizza-meta">
      <div class="pizza-meta__line pizza-meta__line--primary">
        <strong>{{ occupancyMeta }}</strong>
        <span class="pizza-meta__dot">·</span>
        <span>{{ remainingText }}</span>
      </div>
      <p v-if="metaHint" class="pizza-meta__hint">{{ metaHint }}</p>
      <div class="pizza-meta__prices">
        <span>
          пицца целиком:
          <strong>{{ formatKopecks(totalKopecks) }}</strong>
        </span>
        <span
          v-for="flavorId in uniqueFlavors"
          :key="flavorId"
          class="pizza-meta__slice-price"
        >
          <template v-if="uniqueFlavors.length > 1">{{ flavorName(flavorId) }} — </template>
          кусок: {{ effectiveSliceText(flavorId) }}
        </span>
      </div>
    </div>

    <div v-if="isHost && isOpen && pizza.status === 'ACTIVE'" class="pizza-host-edit">
      <p class="pizza-host-edit__note">
        Вкусы и упаковку назначает система. Отмена пиццы освободит её куски и пересоберёт доску.
      </p>
      <div class="pizza-host-edit__actions">
        <button type="button" class="btn btn--ghost btn--small" @click="askCancel">
          Отменить пиццу
        </button>
      </div>
      <div
        v-if="confirmCancel"
        class="confirm-box"
        role="alertdialog"
        aria-label="Подтверждение отмены пиццы"
      >
        <p>
          Отменить «{{ label }}»?
          <strong v-if="occupied > 0">
            Это освободит {{ occupied }} кус. и пересоберёт оставшуюся доску.
          </strong>
        </p>
        <div class="confirm-box__actions">
          <button type="button" class="btn btn--danger btn--small" @click="doCancel">
            Да, отменить
          </button>
          <button type="button" class="btn btn--ghost btn--small" @click="confirmCancel = false">
            Нет
          </button>
        </div>
      </div>
    </div>
  </article>
</template>

<style scoped>
.pizza-card {
  background: #fffdf8;
  border: 1px solid #e6ddd0;
  border-radius: 16px;
  padding: 12px 12px 14px;
  box-shadow: 0 1px 2px rgba(31, 26, 23, 0.05);
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}
.pizza-card--cancelled {
  background: #f4f1eb;
  border-color: #d8d0c4;
}
.pizza-card--ordered {
  border-color: #9bc7a7;
  box-shadow: 0 0 0 1px rgba(46, 128, 73, 0.18);
}
.pizza-card__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}
.pizza-card__title {
  margin: 0;
  font-size: 1rem;
  line-height: 1.25;
}
.pizza-card__number {
  color: #8a4a22;
  font-weight: 800;
}
.pizza-card__flavor-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  margin-top: 4px;
  font-size: 0.76rem;
  color: #5d5348;
}
.flavor-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  background: #f3eee5;
  border-radius: 999px;
  padding: 2px 7px;
}
.flavor-chip--empty {
  background: #ece7df;
  color: #665d53;
  font-style: italic;
}
.leaf-icon {
  width: 13px;
  height: 13px;
  flex: none;
}
.veg-card-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  color: #2e6b35;
  font-size: 0.72rem;
  font-weight: 600;
}
.pizza-status {
  flex: none;
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  padding: 3px 7px;
  border-radius: 999px;
  white-space: nowrap;
}
.pizza-status--collecting {
  background: #fbefd2;
  color: #7a5c16;
}
.pizza-status--ready {
  background: #dff1e3;
  color: #1f6b37;
}
.pizza-status--ordered {
  background: #cfe9d6;
  color: #14592b;
}
.pizza-status--cancelled {
  background: #e6e0d7;
  color: #6c6257;
}
.pizza-stage {
  display: flex;
  justify-content: center;
}
.pizza-box {
  position: relative;
  width: 190px;
  height: 190px;
  flex: none;
}
.pizza-box > .pizza-art {
  position: absolute;
  inset: 0;
}
.progress-ring {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.seats-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.seats-layer :deep(.slice-seat) {
  pointer-events: auto;
}
.pizza-meta {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 0.8rem;
  color: #4b4137;
}
.pizza-meta__line--primary {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: baseline;
}
.pizza-meta__dot {
  opacity: 0.5;
}
.pizza-meta__hint {
  margin: 0;
  font-size: 0.74rem;
  color: #5f5448;
}
.pizza-meta__prices {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
  font-size: 0.76rem;
  color: #5d5348;
}
.pizza-meta__slice-price {
  white-space: nowrap;
}
.pizza-host-edit {
  border-top: 1px dashed #e0d6c7;
  padding-top: 9px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.pizza-host-edit__note {
  margin: 0;
  font-size: 0.72rem;
  color: #5f5448;
  line-height: 1.35;
}
.pizza-host-edit__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.confirm-box {
  background: #fff4e6;
  border: 1px solid #ecc999;
  border-radius: 10px;
  padding: 8px 10px;
  font-size: 0.78rem;
  color: #5a3b16;
}
.confirm-box p {
  margin: 0 0 7px;
}
.confirm-box__actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
</style>
