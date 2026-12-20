<script setup lang="ts">
import { computed } from 'vue'
import { formatKopecks } from '../core/format'
import { MENU, baseSliceKopecks, getMenuPizza, pizzaLabel, sliceFlavorId } from '../core/menu'
import { previewFlavorPizzaNumber } from '../core/packing'
import type { AppState } from '../core/types'

const props = defineProps<{
  state: AppState
}>()

const emit = defineEmits<{
  (event: 'claim-flavor', flavor: string): void
  (event: 'release-claim', claimId: string): void
}>()

const isOpen = computed(() => props.state.gathering.status === 'OPEN')
const actor = computed(
  () => props.state.participants.find((person) => person.id === props.state.actorId) ?? null,
)
const canClaim = computed(() => isOpen.value && actor.value?.status === 'ACTIVE')

const destinations = computed<Record<string, number | null>>(() => {
  const result: Record<string, number | null> = {}
  for (const item of MENU.pizzas) {
    result[item.id] = canClaim.value ? previewFlavorPizzaNumber(props.state, item.id) : null
  }
  return result
})

interface MySlice {
  key: string
  claimId: string
  flavorName: string
  pizzaName: string
  pizzaId: string
  sliceNumber: number
  moved: boolean
}

const mySlices = computed<MySlice[]>(() => {
  const person = actor.value
  if (!person || !isOpen.value) return []
  const list: MySlice[] = []
  const moved = new Set(props.state.gathering.movedClaimIds)
  for (const pizza of props.state.gathering.pizzas) {
    if (pizza.status !== 'ACTIVE') continue
    for (const slice of pizza.slices) {
      if (slice.ownerId !== person.id || !slice.claimId) continue
      const flavorId = sliceFlavorId(pizza, slice.index)
      if (!flavorId) continue
      list.push({
        key: slice.claimId,
        claimId: slice.claimId,
        flavorName: getMenuPizza(flavorId)?.name ?? flavorId,
        pizzaName: pizzaLabel(pizza),
        pizzaId: pizza.id,
        sliceNumber: slice.index + 1,
        moved: moved.has(slice.claimId),
      })
    }
  }
  return list
})

function isVegetarian(flavorId: string): boolean {
  return Boolean(getMenuPizza(flavorId)?.vegetarian)
}

function claimFlavor(flavorId: string) {
  if (!canClaim.value) return
  emit('claim-flavor', flavorId)
}

function releaseClaim(claimId: string) {
  emit('release-claim', claimId)
}
</script>

<template>
  <section class="flavor-picker card" aria-labelledby="flavor-title">
    <header class="flavor-picker__head">
      <div>
        <h2 id="flavor-title">
          Взять кусок
          <span v-if="actor" class="flavor-picker__actor">— сейчас я {{ actor.name }}</span>
        </h2>
        <p class="flavor-picker__hint">
          Выберите вкус из меню: заявка попадёт в каноническую упаковку доски, посчитанную из спроса
          по вкусам. Доска пересобирается сама, порядок кликов не важен; перемещённые куски
          подсвечиваются.
        </p>
      </div>
      <span v-if="mySlices.length > 0" class="flavor-picker__count">
        моих кусков: {{ mySlices.length }}
      </span>
    </header>

    <div class="flavor-grid">
      <button
        v-for="item in MENU.pizzas"
        :key="item.id"
        type="button"
        class="flavor-btn"
        :disabled="!canClaim"
        :aria-label="`Взять кусок: ${item.name}`"
        :title="
          canClaim
            ? `Взять кусок «${item.name}» — пицца подберётся или создастся автоматически`
            : 'Сейчас кусок взять нельзя'
        "
        @click="claimFlavor(item.id)"
      >
        <span class="flavor-btn__name">
          {{ item.name }}
          <svg
            v-if="isVegetarian(item.id)"
            class="leaf-icon"
            viewBox="0 0 24 24"
            role="img"
            aria-label="Вегетарианский вкус"
          >
            <path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14Z" fill="#2f6b35" />
            <path d="M5 19c3-5 7-8 12-10" fill="none" stroke="#e9f5e5" stroke-width="1.6" />
          </svg>
        </span>
        <span class="flavor-btn__price">
          кусок {{ formatKopecks(baseSliceKopecks(item.id)) }}
          <svg class="flavor-btn__plus" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M12 5v14M5 12h14"
              fill="none"
              stroke="currentColor"
              stroke-width="2.4"
              stroke-linecap="round"
            />
          </svg>
        </span>
        <span v-if="canClaim && destinations[item.id]" class="flavor-btn__dest">
          уйдёт в пиццу #{{ destinations[item.id] }}
        </span>
        <span v-else-if="!canClaim" class="flavor-btn__dest flavor-btn__dest--muted">
          выбор недоступен
        </span>
      </button>
    </div>

    <div v-if="!isOpen" class="flavor-picker__notice">
      Сбор закрыт — новые куски не добавить.
    </div>
    <div v-else-if="actor?.status === 'LEFT'" class="flavor-picker__notice">
      Вы вышли из сбора — сначала вернитесь, чтобы брать куски.
    </div>

    <div v-if="isOpen" class="my-slices">
      <h3>Мои куски</h3>
      <p v-if="mySlices.length === 0" class="my-slices__empty">
        Вы ещё не взяли ни одного куска. Нажмите на вкус выше — пицца появится на доске сама.
      </p>
      <ul v-else class="my-slices__list">
        <li
          v-for="item in mySlices"
          :key="item.key"
          class="my-slice"
          :class="{ 'my-slice--moved': item.moved }"
        >
          <span>
            <strong>{{ item.flavorName }}</strong>
            · {{ item.pizzaName }} ({{ item.pizzaId }}), кусок {{ item.sliceNumber }}
            <span v-if="item.moved" class="my-slice__moved">перемещён</span>
          </span>
          <button
            type="button"
            class="btn btn--ghost btn--small"
            :aria-label="`Освободить кусок: ${item.flavorName}, ${item.pizzaName}`"
            @click="releaseClaim(item.claimId)"
          >
            Освободить
          </button>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.flavor-picker {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.flavor-picker__head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 4px 12px;
}
.flavor-picker__head h2 {
  margin: 0;
  font-size: 1.08rem;
}
.flavor-picker__actor {
  font-size: 0.78rem;
  font-weight: 500;
  color: #5f5448;
  margin-left: 4px;
}
.flavor-picker__hint {
  margin: 3px 0 0;
  font-size: 0.78rem;
  color: #5f5448;
  line-height: 1.4;
  max-width: 720px;
}
.flavor-picker__count {
  font-size: 0.74rem;
  font-weight: 600;
  background: #efe6d3;
  color: #5b4720;
  border-radius: 999px;
  padding: 3px 9px;
  white-space: nowrap;
}
.flavor-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(155px, 1fr));
  gap: 8px;
}
.flavor-btn {
  border: 1px solid #d6c8b6;
  background: #fff;
  border-radius: 12px;
  padding: 9px 11px;
  text-align: left;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-height: 56px;
  color: #241b12;
  font: inherit;
  transition:
    background 0.12s ease,
    border-color 0.12s ease,
    transform 0.08s ease;
  touch-action: manipulation;
}
.flavor-btn:hover:not(:disabled) {
  background: #fff5e8;
  border-color: #c27a45;
}
.flavor-btn:active:not(:disabled) {
  transform: translateY(1px);
}
.flavor-btn:focus-visible {
  outline: 3px solid #241b12;
  outline-offset: 2px;
}
.flavor-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
  background: #f1ece4;
}
.flavor-btn__name {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.88rem;
  font-weight: 700;
  line-height: 1.2;
}
.leaf-icon {
  width: 13px;
  height: 13px;
  flex: none;
}
.flavor-btn__price {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 0.72rem;
  color: #5f5448;
}
.flavor-btn__plus {
  width: 22px;
  height: 22px;
  flex: none;
  border-radius: 50%;
  background: #a8322d;
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}
.flavor-btn__dest {
  font-size: 0.68rem;
  color: #5b4720;
  background: #f6ecd8;
  border-radius: 6px;
  padding: 2px 5px;
  align-self: flex-start;
}
.flavor-btn__dest--muted {
  color: #5f5448;
  background: transparent;
  padding: 2px 0;
}
.flavor-picker__notice {
  font-size: 0.78rem;
  background: #fff2e3;
  border: 1px solid #ecd0a8;
  border-radius: 8px;
  padding: 7px 9px;
  color: #5d4012;
}
.my-slices {
  border-top: 1px dashed #e0d6c7;
  padding-top: 9px;
}
.my-slices h3 {
  margin: 0 0 5px;
  font-size: 0.86rem;
}
.my-slices__empty {
  margin: 0;
  font-size: 0.76rem;
  color: #5f5448;
}
.my-slices__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.my-slice {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 5px 10px;
  font-size: 0.78rem;
  background: #faf6ef;
  border: 1px solid #ece3d6;
  border-radius: 9px;
  padding: 6px 8px;
}
.my-slice .btn {
  min-height: 44px;
  padding-block: 8px;
}
.my-slice--moved {
  border-color: #d29a2f;
  background: #fff7e6;
}
.my-slice__moved {
  font-size: 0.66rem;
  font-weight: 700;
  color: #7a5310;
  background: #f6e2ad;
  border-radius: 999px;
  padding: 1px 5px;
  margin-left: 4px;
  white-space: nowrap;
}
</style>
