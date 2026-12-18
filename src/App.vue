<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { calculateMoney } from './core/money'
import { formatKopecks, formatKopecksExact } from './core/format'
import { pizzaLabel } from './core/menu'
import type { AppEvent, AppState, MoneyBreakdown } from './core/types'
import ActorControls from './components/ActorControls.vue'
import FlavorPicker from './components/FlavorPicker.vue'
import HostPanel from './components/HostPanel.vue'
import LogPanel from './components/LogPanel.vue'
import MoneyPanel from './components/MoneyPanel.vue'
import PizzaCard from './components/PizzaCard.vue'
import {
  dispatchPersisted,
  openPersistence,
  subscribeRemote,
} from './storage/idb'

const state = shallowRef<AppState | null>(null)
const storageMode = ref<'idb' | 'memory'>('idb')
const toast = ref<{ text: string; kind: 'error' | 'info' } | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | null = null
let unsubscribe: (() => void) | null = null

function showToast(text: string, kind: 'error' | 'info' = 'info') {
  toast.value = { text, kind }
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toast.value = null
  }, 3600)
}

async function dispatch(event: AppEvent) {
  const result = await dispatchPersisted(event)
  state.value = result.state
  if (result.error) {
    showToast(result.error, 'error')
  }
  return result
}

async function claimFlavor(flavor: string) {
  const result = await dispatch({ type: 'CLAIM_FLAVOR_SLICE', flavor })
  if (!result.error && result.changed) {
    const entries = result.state.gathering.log
    const last = entries[entries.length - 1]
    if (last && last.kind === 'claim') showToast(last.text, 'info')
  }
}

onMounted(async () => {
  const opened = await openPersistence(Date.now())
  state.value = opened.state
  storageMode.value = opened.mode
  if (opened.mode === 'memory') {
    showToast('IndexedDB недоступна — состояние не сохранится после перезагрузки', 'error')
  }
  unsubscribe = subscribeRemote((remote) => {
    state.value = remote
  })
})

onBeforeUnmount(() => {
  unsubscribe?.()
  if (toastTimer) clearTimeout(toastTimer)
})

const isOpen = computed(() => state.value?.gathering.status === 'OPEN')
const isHost = computed(() => state.value?.actorId === state.value?.hostId)
const actor = computed(() =>
  state.value?.participants.find((person) => person.id === state.value?.actorId) ?? null,
)
const money = computed<MoneyBreakdown>(() => {
  const current = state.value
  if (!current) {
    return calculateMoney({
      schemaVersion: 1,
      now: 0,
      actorId: '',
      hostId: '',
      participants: [],
      nextParticipantSeq: 1,
      nextGatheringSeq: 1,
      gathering: {
        id: '',
        status: 'CLOSED_NO_ORDER',
        createdAt: 0,
        deadline: 0,
        closedAt: null,
        closeReason: null,
        pizzas: [],
        nextPizzaSeq: 1,
        nextLogSeq: 1,
        result: null,
        log: [],
      },
      bank: { totalKopecks: 0, contributions: [] },
    })
  }
  if (current.gathering.result) return current.gathering.result.money
  return calculateMoney(current)
})

const statusTitle = computed(() => {
  const current = state.value
  if (!current) return ''
  if (current.gathering.status === 'OPEN') return 'Сбор идёт'
  if (current.gathering.status === 'CLOSED_ORDER') return 'Сбор закрыт — заказ отправлен в пиццерию'
  return 'Сбор закрыт — заказ не состоялся'
})

const statusDetail = computed(() => {
  const current = state.value
  if (!current) return ''
  const g = current.gathering
  if (g.status === 'OPEN') {
    const left = Math.max(0, g.deadline - current.now)
    const minutes = Math.ceil(left / 60000)
    return left <= 0
      ? 'Дедлайн наступил — сбор закроется при следующем действии'
      : `До дедлайна: ${minutes} мин · ${g.pizzas.filter((p) => p.status === 'ACTIVE').length} пицц в сборе`
  }
  const reason = g.closeReason === 'early' ? 'закрыт хостом досрочно' : 'закрыт по дедлайну'
  if (g.status === 'CLOSED_NO_ORDER') {
    return `${reason} · ${g.result?.message ?? 'заказ не состоялся'}`
  }
  return `${reason} · ${g.result?.message ?? 'заказ отправлен'}`
})

function clockText(at: number): string {
  return new Date(at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
}

const bankContributions = computed(() =>
  [...(state.value?.bank.contributions ?? [])].sort((a, b) => b.closedAt - a.closedAt),
)

async function copyText(text: string, successMessage: string) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text)
    } else {
      const area = document.createElement('textarea')
      area.value = text
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      document.execCommand('copy')
      document.body.removeChild(area)
    }
    showToast(successMessage, 'info')
  } catch {
    showToast('Не удалось скопировать — буфер обмена недоступен', 'error')
  }
}

function copyLink() {
  const current = state.value
  if (!current) return
  const url = new URL(window.location.href)
  url.searchParams.set('g', current.gathering.id)
  void copyText(
    url.toString(),
    'Ссылка на сбор скопирована (демо: состояние живёт в этом браузере)',
  )
}

async function copySummary() {
  const current = state.value
  const result = current?.gathering.result
  if (!current || !result) return
  const lines: string[] = []
  lines.push('Кусок — итог сбора')
  lines.push(
    result.status === 'CLOSED_ORDER'
      ? 'Заказ отправлен в пиццерию.'
      : `Заказ не состоялся: ${result.message}`,
  )
  if (result.status === 'CLOSED_ORDER') {
    lines.push('')
    lines.push('В заказе:')
    for (const pizzaId of result.orderedPizzaIds) {
      const pizza = current.gathering.pizzas.find((item) => item.id === pizzaId)
      if (pizza) lines.push(`- ${pizzaLabel(pizza)} (${pizza.id})`)
    }
    lines.push('')
    lines.push('Кто сколько должен:')
    const people = current.participants
      .map((person) => ({ person, money: result.money.persons[person.id] }))
      .filter((item) => (item.money?.payableKopecks ?? 0) > 0)
      .sort((a, b) => (a.money?.payableKopecks ?? 0) - (b.money?.payableKopecks ?? 0))
    for (const item of people) {
      const personMoney = item.money
      if (!personMoney) continue
      lines.push(
        `- ${item.person.name}: ${formatKopecks(personMoney.payableKopecks)} (точно ${formatKopecksExact(personMoney.exactKopecks)})`,
      )
    }
    lines.push('')
    lines.push(`Счёт: ${formatKopecksExact(result.money.invoiceKopecks)}`)
    lines.push(`В копилку офиса: +${formatKopecksExact(result.money.bankContributionKopecks)}`)
  } else {
    lines.push('Все должны 0 ₽, доставка 0 ₽, копилка не тронута.')
  }
  lines.push(`Сбор: ${current.gathering.id}`)
  await copyText(lines.join('\n'), 'Сводка скопирована в буфер обмена')
}
</script>

<template>
  <div v-if="!state" class="app-loading">
    <p>Загружаем сбор…</p>
  </div>
  <div v-else class="app">
    <header class="app-header">
      <div class="app-header__brand">
        <div class="logo-mark" aria-hidden="true">
          <span></span><span></span><span></span><span></span>
        </div>
        <div>
          <h1>Кусок</h1>
          <p class="app-header__tagline">
            Пятничная пицца по кускам: бери сколько съешь, плати за своё.
          </p>
        </div>
      </div>
      <div class="app-header__side">
        <span class="status-pill" :class="{ 'status-pill--open': isOpen, 'status-pill--closed': !isOpen }">
          {{ statusTitle }}
        </span>
        <span class="status-detail">{{ statusDetail }}</span>
        <details class="bank-box">
          <summary>
            Копилка офиса: <strong>{{ formatKopecksExact(state.bank.totalKopecks) }}</strong>
            <span class="bank-box__more">журнал взносов</span>
          </summary>
          <div class="bank-box__body">
            <p>
              Общая копилка группы: только накопление, без чаевых и трат. Избыток от округления
              вверх до целого рубля попадает сюда при закрытии заказа.
            </p>
            <ul v-if="bankContributions.length > 0" class="bank-list">
              <li v-for="item in bankContributions" :key="item.id">
                <span>Сбор {{ item.gatheringId }} · {{ clockText(item.closedAt) }}</span>
                <strong>+{{ formatKopecksExact(item.amountKopecks) }}</strong>
              </li>
            </ul>
            <p v-else class="bank-box__empty">
              Взносов пока нет — первый появится после закрытия заказа с избытком округления.
            </p>
          </div>
        </details>
      </div>
    </header>

    <div v-if="storageMode === 'memory'" class="storage-warning">
      Работаем без IndexedDB: состояние не переживёт перезагрузку страницы.
    </div>

    <section
      v-if="state.gathering.status !== 'OPEN'"
      class="result-banner"
      :class="state.gathering.status === 'CLOSED_ORDER' ? 'result-banner--ok' : 'result-banner--none'"
      role="status"
    >
      <strong>{{ statusTitle }}</strong>
      <span>{{ statusDetail }}</span>
      <span v-if="state.gathering.result?.fallbacks.length" class="result-banner__fallback">
        Фолбэк при закрытии:
        <template v-for="(fb, index) in state.gathering.result.fallbacks" :key="fb.personId">
          <template v-if="index > 0">; </template>
          {{
            state.participants.find((person) => person.id === fb.personId)?.name ?? fb.personId
          }}
          —
          {{ fb.reason === 'moved' ? `перенесено ${fb.count} кус. на ${fb.targetPizzaId}` : `некуда перенести ${fb.count} кус.` }}
        </template>
      </span>
    </section>

    <ActorControls
      :state="state"
      @set-actor="dispatch({ type: 'SET_ACTOR', actorId: $event })"
      @set-time="dispatch({ type: 'SET_TIME', to: $event })"
      @leave="dispatch({ type: 'LEAVE' })"
      @rejoin="dispatch({ type: 'REJOIN' })"
      @set-fallback="dispatch({ type: 'SET_FALLBACK', fromFlavor: $event?.fromFlavor ?? null, toFlavor: $event?.toFlavor ?? null })"
    />

    <FlavorPicker
      :state="state"
      @claim-flavor="claimFlavor"
      @release-slice="dispatch({ type: 'RELEASE_SLICE', pizzaId: $event.pizzaId, sliceIndex: $event.sliceIndex })"
    />

    <HostPanel
      :state="state"
      @add-participant="dispatch({ type: 'ADD_PARTICIPANT', name: $event })"
      @extend-deadline="dispatch({ type: 'EXTEND_DEADLINE', deadline: $event })"
      @close-early="dispatch({ type: 'CLOSE_EARLY' })"
      @create-gathering="dispatch({ type: 'CREATE_GATHERING', deadline: $event })"
      @copy-summary="copySummary"
      @copy-link="copyLink"
    />

    <div class="workspace">
      <section class="pizzas-section" aria-labelledby="pizzas-title">
        <div class="section-head">
          <h2 id="pizzas-title">Пиццы {{ state.gathering.pizzas.length ? `(${state.gathering.pizzas.length})` : '' }}</h2>
          <p>
            Доска строится сама из выбранных кусков: вкус выбирается выше, кусок попадает в
            подходящую пиццу или создаёт новую. Свой кусок на доске можно освободить нажатием.
            Пицца уходит в заказ, если набрала 6 из 8 кусков.
          </p>
          <p v-if="actor?.status === 'LEFT'" class="section-warning">
            Вы вышли из сбора: куски брать нельзя, пока не вернётесь.
          </p>
        </div>

        <div v-if="state.gathering.pizzas.length > 0" class="pizza-grid">
          <PizzaCard
            v-for="pizza in state.gathering.pizzas"
            :key="pizza.id"
            :pizza="pizza"
            :state="state"
            :money="money"
            :is-host="isHost"
            @release="dispatch({ type: 'RELEASE_SLICE', pizzaId: $event.pizzaId, sliceIndex: $event.sliceIndex })"
            @set-flavors="dispatch({ type: 'SET_PIZZA_FLAVORS', pizzaId: $event.pizzaId, halfA: $event.halfA, halfB: $event.halfB })"
            @cancel-pizza="dispatch({ type: 'CANCEL_PIZZA', pizzaId: $event })"
            @remove-pizza="dispatch({ type: 'REMOVE_PIZZA', pizzaId: $event })"
          />
        </div>
        <div v-else class="empty-pizzas card">
          <p>
            На доске пока нет пицц. Выберите вкус куска в блоке «Взять кусок» — подходящая пицца
            появится автоматически.
          </p>
        </div>
      </section>

      <aside class="finance-column">
        <MoneyPanel :state="state" :money="money" />
        <LogPanel :state="state" />
      </aside>
    </div>

    <div
      v-if="toast"
      class="toast"
      :class="toast.kind === 'error' ? 'toast--error' : 'toast--info'"
      role="status"
      aria-live="polite"
    >
      {{ toast.text }}
    </div>
  </div>
</template>
