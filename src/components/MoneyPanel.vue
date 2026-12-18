<script setup lang="ts">
import { computed } from 'vue'
import { formatKopecks, formatKopecksExact } from '../core/format'
import { getMenuPizza, pizzaLabel, sliceFlavorId } from '../core/menu'
import type { AppState, MoneyBreakdown, PersonBreakdown } from '../core/types'

const props = defineProps<{
  state: AppState
  money: MoneyBreakdown
}>()

const isOpen = computed(() => props.state.gathering.status === 'OPEN')
const isNoOrder = computed(() => props.state.gathering.status === 'CLOSED_NO_ORDER')
const orderedPizzaIds = computed(() => new Set(props.money.orderedPizzaIds))

function flavorName(flavorId: string): string {
  return getMenuPizza(flavorId)?.name ?? flavorId
}

function pizzaName(pizzaId: string): string {
  const pizza = props.state.gathering.pizzas.find((item) => item.id === pizzaId)
  return pizza ? `${pizzaLabel(pizza)} (${pizza.id})` : pizzaId
}

interface PersonRow {
  person: PersonBreakdown
  name: string
  color: string
  status: string
  isHost: boolean
  pendingSlices: Array<{ key: string; flavorName: string; pizzaName: string; sliceNumber: number; occupied: number }>
}

const rows = computed<PersonRow[]>(() => {
  const list: PersonRow[] = props.state.participants.map((participant) => {
    const breakdown = props.money.persons[participant.id]
    const person: PersonBreakdown = breakdown ?? {
      personId: participant.id,
      slices: [],
      pizzaKopecks: 0,
      deliveryKopecks: 0,
      exactKopecks: 0,
      payableKopecks: 0,
      contributionKopecks: 0,
      isEater: false,
    }
    const pendingSlices: PersonRow['pendingSlices'] = []
    if (isOpen.value) {
      for (const pizza of props.state.gathering.pizzas) {
        if (pizza.status !== 'ACTIVE' || orderedPizzaIds.value.has(pizza.id)) continue
        const occupied = pizza.slices.filter((slice) => slice.ownerId !== null).length
        for (const slice of pizza.slices) {
          if (slice.ownerId !== participant.id) continue
          const flavorId = sliceFlavorId(pizza, slice.index)
          if (!flavorId) continue
          pendingSlices.push({
            key: `${pizza.id}:${slice.index}`,
            flavorName: flavorName(flavorId),
            pizzaName: `${pizzaLabel(pizza)} (${pizza.id})`,
            sliceNumber: slice.index + 1,
            occupied,
          })
        }
      }
    }
    return {
      person,
      name: participant.name,
      color: participant.color,
      status: participant.status,
      isHost: participant.id === props.state.hostId,
      pendingSlices,
    }
  })
  const weight = (row: PersonRow) => (row.person.payableKopecks > 0 || row.person.slices.length > 0 ? 0 : 1)
  return list.sort((a, b) => weight(a) - weight(b))
})

const totalEaters = computed(() => props.money.eaters.length)
const selectedPizzasCount = computed(() => props.money.orderedPizzaIds.length)

function contributionText(kopecks: number): string {
  return `${kopecks >= 0 ? '+' : '−'}${formatKopecksExact(Math.abs(kopecks))}`
}
</script>

<template>
  <section class="money-panel card" aria-labelledby="money-title">
    <header class="money-panel__head">
      <h2 id="money-title">
        {{ isOpen ? 'Предварительный итог' : isNoOrder ? 'Заказ не состоялся' : 'Итог заказа' }}
      </h2>
      <span v-if="isOpen" class="money-panel__status money-panel__status--open">
        предварительно, сумма изменится до закрытия
      </span>
      <span v-else-if="isNoOrder" class="money-panel__status money-panel__status--none">
        все должны 0 ₽ · доставка 0 ₽ · копилка не тронута
      </span>
      <span v-else class="money-panel__status money-panel__status--done">
        долг заморожен
      </span>
    </header>

    <div class="money-totals">
      <div class="money-total">
        <span class="money-total__label">Набрано пицц</span>
        <strong>{{ selectedPizzasCount }}</strong>
      </div>
      <div class="money-total">
        <span class="money-total__label">Пиццы</span>
        <strong>{{ formatKopecksExact(money.subtotalKopecks) }}</strong>
      </div>
      <div class="money-total">
        <span class="money-total__label">Скидка {{ money.discountPercent }}%</span>
        <strong>−{{ formatKopecksExact(money.discountKopecks) }}</strong>
      </div>
      <div class="money-total">
        <span class="money-total__label">Доставка</span>
        <strong>{{ formatKopecksExact(money.deliveryTotalKopecks) }}</strong>
        <span v-if="totalEaters > 0" class="money-total__hint">на {{ totalEaters }} едоков поровну</span>
      </div>
      <div class="money-total money-total--accent">
        <span class="money-total__label">Счёт</span>
        <strong>{{ formatKopecksExact(money.invoiceKopecks) }}</strong>
      </div>
      <div class="money-total money-total--accent">
        <span class="money-total__label">К оплате всего</span>
        <strong>{{ formatKopecksExact(money.sumPayableKopecks) }}</strong>
      </div>
      <div class="money-total">
        <span class="money-total__label">В копилку</span>
        <strong>{{ contributionText(money.bankContributionKopecks) }}</strong>
      </div>
    </div>

    <p v-if="!isNoOrder && totalEaters > 0" class="money-formula">
      Σ «к оплате» = счёт + взнос в копилку:
      {{ formatKopecksExact(money.sumPayableKopecks) }} =
      {{ formatKopecksExact(money.invoiceKopecks) }} +
      {{ formatKopecksExact(money.bankContributionKopecks) }}.
      Доставка {{ formatKopecksExact(money.deliveryTotalKopecks) }} делится поровну между
      едоками (у кого есть кусок в заказе), 0 кусков → 0 ₽.
    </p>

    <ul class="person-list">
      <li v-for="row in rows" :key="row.person.personId" class="person-row">
        <details class="person-details" :open="row.person.personId === state.actorId">
          <summary class="person-summary">
            <span class="person-summary__who">
              <span class="person-dot" :style="{ background: row.color }" aria-hidden="true"></span>
              <span class="person-summary__name">{{ row.name }}</span>
              <span v-if="row.isHost" class="tag">хост</span>
              <span v-if="row.status === 'LEFT'" class="tag tag--muted">
                {{ isOpen ? 'вышел из сбора' : 'вышел — долг заморожен' }}
              </span>
            </span>
            <span class="person-summary__money">
              <strong>{{ formatKopecks(row.person.payableKopecks) }}</strong>
              <span class="person-summary__exact">
                точно {{ formatKopecksExact(row.person.exactKopecks) }}
              </span>
            </span>
          </summary>

          <div class="person-breakdown">
            <template v-if="row.person.slices.length > 0">
              <ul class="breakdown-lines">
                <li v-for="slice in row.person.slices" :key="slice.sliceId">
                  <span>
                    {{ flavorName(slice.flavorId) }} · {{ pizzaName(slice.pizzaId) }}, кусок
                    {{ slice.sliceIndex + 1 }}
                  </span>
                  <span>
                    <strong>{{ formatKopecksExact(slice.chargedKopecks) }}</strong>
                    <small v-if="slice.chargedKopecks !== slice.baseKopecks">
                      (база {{ formatKopecksExact(slice.baseKopecks) }})
                    </small>
                  </span>
                </li>
              </ul>
            </template>
            <p v-else class="breakdown-empty">Кусков в заказе нет — 0 ₽.</p>

            <div v-if="row.person.deliveryKopecks > 0" class="breakdown-line breakdown-line--delivery">
              <span>Доставка (поровну на {{ totalEaters }} едоков)</span>
              <strong>{{ formatKopecksExact(row.person.deliveryKopecks) }}</strong>
            </div>
            <div class="breakdown-line">
              <span>Точно (пиццы + доставка)</span>
              <span>{{ formatKopecksExact(row.person.exactKopecks) }}</span>
            </div>
            <div class="breakdown-line">
              <span>К оплате — вверх до целого рубля</span>
              <strong>{{ formatKopecksExact(row.person.payableKopecks) }}</strong>
            </div>
            <div class="breakdown-line breakdown-line--bank">
              <span>В копилку офиса с этой суммы</span>
              <span>{{ contributionText(row.person.contributionKopecks) }}</span>
            </div>
            <p v-if="row.person.isEater" class="breakdown-caption">
              Едок: доставка начислена поровну, независимо от числа кусков.
            </p>

            <div v-if="row.pendingSlices.length > 0" class="pending-box">
              <strong>Ещё не в заказе (пицца не набрала 6 кусков):</strong>
              <ul class="breakdown-lines">
                <li v-for="pending in row.pendingSlices" :key="pending.key">
                  <span>
                    {{ pending.flavorName }} · {{ pending.pizzaName }}, кусок
                    {{ pending.sliceNumber }}
                  </span>
                  <small>{{ pending.occupied }}/8 — пока 0 ₽</small>
                </li>
              </ul>
            </div>
          </div>
        </details>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.money-panel {
  padding: 14px;
}
.money-panel__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px 10px;
  margin-bottom: 10px;
}
.money-panel__head h2 {
  margin: 0;
  font-size: 1.08rem;
}
.money-panel__status {
  font-size: 0.74rem;
  border-radius: 999px;
  padding: 3px 8px;
  font-weight: 600;
}
.money-panel__status--open {
  background: #fbefd2;
  color: #7a5c16;
}
.money-panel__status--done {
  background: #dff1e3;
  color: #1f6b37;
}
.money-panel__status--none {
  background: #e6e0d7;
  color: #5d5348;
}
.money-totals {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(118px, 1fr));
  gap: 7px;
  margin-bottom: 8px;
}
.money-total {
  background: #f6f1e8;
  border-radius: 10px;
  padding: 7px 9px;
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.money-total--accent {
  background: #efe6d3;
}
.money-total__label {
  font-size: 0.68rem;
  color: #6a5f53;
}
.money-total strong {
  font-size: 0.92rem;
  overflow-wrap: anywhere;
}
.money-total__hint {
  font-size: 0.65rem;
  color: #5f5448;
}
.money-formula {
  margin: 0 0 10px;
  font-size: 0.73rem;
  color: #6a5f53;
  line-height: 1.4;
}
.person-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.person-row {
  border: 1px solid #ebe3d7;
  border-radius: 10px;
  background: #fffdf9;
}
.person-details summary {
  cursor: pointer;
  list-style: none;
}
.person-details summary::-webkit-details-marker {
  display: none;
}
.person-summary {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 7px 9px;
  font-size: 0.84rem;
}
.person-summary__who {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}
.person-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex: none;
}
.person-summary__name {
  font-weight: 600;
}
.tag {
  font-size: 0.64rem;
  border-radius: 999px;
  background: #efe6d3;
  color: #6a5125;
  padding: 1px 6px;
  white-space: nowrap;
}
.tag--muted {
  background: #ece7df;
  color: #665d53;
}
.person-summary__money {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  line-height: 1.2;
  white-space: nowrap;
}
.person-summary__exact {
  font-size: 0.68rem;
  color: #5f5448;
}
.person-breakdown {
  border-top: 1px dashed #e6ddd0;
  padding: 8px 9px 9px;
  font-size: 0.76rem;
  color: #4b4137;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.breakdown-lines {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.breakdown-lines li {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}
.breakdown-lines li > span:first-child {
  min-width: 0;
}
.breakdown-lines li > span:last-child {
  white-space: nowrap;
}
.breakdown-lines small {
  color: #5f5448;
}
.breakdown-empty {
  margin: 0;
  color: #5f5448;
}
.breakdown-line {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  border-top: 1px solid #f0e9de;
  padding-top: 4px;
}
.breakdown-line--delivery {
  color: #4f5d75;
}
.breakdown-line--bank {
  color: #6f5a2a;
}
.breakdown-caption {
  margin: 0;
  font-size: 0.68rem;
  color: #5f5448;
}
.pending-box {
  background: #fff6e5;
  border: 1px solid #f0dcb5;
  border-radius: 8px;
  padding: 6px 8px;
  font-size: 0.72rem;
}
.pending-box strong {
  display: block;
  margin-bottom: 3px;
  font-weight: 600;
}
</style>
