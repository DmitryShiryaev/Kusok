<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'
import { MENU } from '../core/menu'
import type { AppState } from '../core/types'

const props = defineProps<{
  state: AppState
}>()

const emit = defineEmits<{
  (event: 'set-actor', actorId: string): void
  (event: 'set-time', to: number): void
  (event: 'leave'): void
  (event: 'rejoin'): void
  (event: 'set-fallback', payload: { fromFlavor: string; toFlavor: string } | null): void
}>()

const actor = computed(
  () => props.state.participants.find((person) => person.id === props.state.actorId) ?? null,
)
const isOpen = computed(() => props.state.gathering.status === 'OPEN')
const actorIsActive = computed(() => actor.value?.status === 'ACTIVE')
const confirmLeave = ref(false)

const fallbackFrom = ref('pepperoni')
const fallbackTo = ref('margherita')

watchEffect(() => {
  const fallback = actor.value?.fallback
  fallbackFrom.value = fallback?.fromFlavor ?? 'pepperoni'
  fallbackTo.value = fallback?.toFlavor ?? 'margherita'
})

function onActorChange(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  emit('set-actor', value)
}

function shiftTime(deltaMs: number) {
  emit('set-time', props.state.now + deltaMs)
}

function toDeadline() {
  emit('set-time', props.state.gathering.deadline)
}

function saveFallback() {
  if (fallbackFrom.value === fallbackTo.value) {
    emit('set-fallback', { fromFlavor: fallbackFrom.value, toFlavor: fallbackTo.value })
    return
  }
  emit('set-fallback', { fromFlavor: fallbackFrom.value, toFlavor: fallbackTo.value })
}

function clearFallback() {
  emit('set-fallback', null)
}

function doLeave() {
  confirmLeave.value = false
  emit('leave')
}

function clockText(at: number): string {
  return new Date(at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
}

const canGoBack = computed(() => isOpen.value)
const canGoToDeadline = computed(
  () => isOpen.value || props.state.gathering.deadline >= props.state.now,
)
</script>

<template>
  <section class="demo-panel card" aria-label="Демо-стенд">
    <div class="demo-panel__row">
      <label class="field actor-switch">
        <span>Сейчас я —</span>
        <select :value="state.actorId" @change="onActorChange">
          <option v-for="person in state.participants" :key="person.id" :value="person.id">
            {{ person.name }}{{ person.id === state.hostId ? ' (хост)' : '' }}{{
              person.status === 'LEFT' ? ' — вышел' : ''
            }}
          </option>
        </select>
      </label>

      <div class="time-control" aria-label="Перемотка виртуального времени">
        <div class="time-control__clock">
          <span>Витринное время: <strong>{{ clockText(state.now) }}</strong></span>
          <span class="time-control__deadline">
            дедлайн {{ clockText(state.gathering.deadline) }}
            <template v-if="isOpen"> · осталось до конца сбора</template>
            <template v-else> · сбор закрыт</template>
          </span>
        </div>
        <div class="time-control__buttons">
          <button
            type="button"
            class="btn btn--ghost btn--small"
            :disabled="!canGoBack"
            :title="!canGoBack ? 'После закрытия перемотка назад запрещена' : 'Назад на 5 минут'"
            @click="shiftTime(-5 * 60000)"
          >
            −5 мин
          </button>
          <button type="button" class="btn btn--ghost btn--small" @click="shiftTime(60000)">
            +1 мин
          </button>
          <button type="button" class="btn btn--ghost btn--small" @click="shiftTime(5 * 60000)">
            +5 мин
          </button>
          <button type="button" class="btn btn--ghost btn--small" @click="shiftTime(15 * 60000)">
            +15 мин
          </button>
          <button
            type="button"
            class="btn btn--ghost btn--small"
            :disabled="!canGoToDeadline"
            @click="toDeadline"
          >
            К дедлайну
          </button>
        </div>
      </div>
    </div>

    <div class="actor-box">
      <div class="actor-box__main">
        <span class="person-dot" :style="{ background: actor?.color ?? '#777' }" aria-hidden="true"></span>
        <div>
          <strong>{{ actor?.name ?? 'Участник' }}</strong>
          <span v-if="actor?.id === state.hostId" class="tag">хост</span>
          <span v-if="actor?.status === 'LEFT'" class="tag tag--muted">вышел из сбора</span>
          <p v-if="actor?.note" class="actor-box__note">{{ actor.note }}</p>
        </div>
        <div class="actor-box__actions">
          <button
            v-if="actor?.status === 'LEFT'"
            type="button"
            class="btn btn--primary btn--small"
            @click="emit('rejoin')"
          >
            Вернуться в сбор
          </button>
          <button
            v-else-if="actor"
            type="button"
            class="btn btn--ghost btn--small"
            @click="confirmLeave = true"
          >
            Выйти из сбора
          </button>
        </div>
      </div>

      <div v-if="confirmLeave && actor" class="confirm-box" role="alertdialog" aria-label="Подтверждение выхода из сбора">
        <p>
          Выйти из сбора?
          <template v-if="isOpen">
            Все ваши куски освободятся, настройка фолбэка сотрётся. Вернуться можно, но прежние куски не восстановятся.
          </template>
          <template v-else>Долг останется замороженным в итоговой таблице.</template>
        </p>
        <div class="confirm-box__actions">
          <button type="button" class="btn btn--danger btn--small" @click="doLeave">Да, выйти</button>
          <button type="button" class="btn btn--ghost btn--small" @click="confirmLeave = false">Нет</button>
        </div>
      </div>

      <div v-if="actor?.status === 'LEFT'" class="notice notice--muted">
        Вы вышли из сбора — брать куски нельзя. Возврат не восстановит прежние куски и фолбэк.
      </div>
      <div v-if="!isOpen && actor?.status === 'ACTIVE'" class="notice notice--muted">
        Сбор закрыт: куски и суммы заморожены, изменения недоступны.
      </div>

      <div v-if="isOpen && actorIsActive" class="fallback-editor">
        <div class="fallback-editor__title">
          <strong>Автофолбэк:</strong> если выбранный вкус не наберётся при закрытии
        </div>
        <div class="fallback-editor__controls">
          <label class="field field--small">
            <span>Если вкус</span>
            <select v-model="fallbackFrom">
              <option v-for="item in MENU.pizzas" :key="item.id" :value="item.id">
                {{ item.name }}
              </option>
            </select>
          </label>
          <span class="fallback-editor__arrow" aria-hidden="true">→</span>
          <label class="field field--small">
            <span>То согласен на</span>
            <select v-model="fallbackTo">
              <option v-for="item in MENU.pizzas" :key="item.id" :value="item.id">
                {{ item.name }}
              </option>
            </select>
          </label>
          <button type="button" class="btn btn--primary btn--small" @click="saveFallback">
            Задать
          </button>
          <button
            v-if="actor?.fallback"
            type="button"
            class="btn btn--ghost btn--small"
            @click="clearFallback"
          >
            Убрать
          </button>
        </div>
        <p v-if="actor?.fallback" class="fallback-editor__current">
          Сейчас:
          <strong>
            {{ MENU.pizzas.find((item) => item.id === actor?.fallback?.fromFlavor)?.name }} →
            {{ MENU.pizzas.find((item) => item.id === actor?.fallback?.toFlavor)?.name }}
          </strong>
          — перенос только при закрытии, все куски выбранного вкуса на провалившихся пиццах, один проход.
        </p>
        <p v-else class="fallback-editor__current">Автофолбэк не задан.</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.demo-panel {
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.demo-panel__row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px;
  justify-content: space-between;
}
.actor-switch {
  min-width: 190px;
}
.actor-switch select {
  min-height: 40px;
  border-radius: 10px;
  border: 1px solid #cdbfae;
  background: #fff;
  padding: 6px 8px;
  font: inherit;
  color: #2b2118;
  font-weight: 600;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 0.72rem;
  color: #6a5f53;
  min-width: 0;
}
.time-control {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}
.time-control__clock {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  align-items: baseline;
  font-size: 0.76rem;
  color: #4b4137;
}
.time-control__deadline {
  color: #5f5448;
}
.time-control__buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.actor-box {
  border-top: 1px dashed #e0d6c7;
  padding-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.actor-box__main {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 0.86rem;
}
.person-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  flex: none;
  margin-top: 3px;
}
.actor-box__main > div:nth-child(2) {
  flex: 1;
  min-width: 150px;
}
.actor-box__note {
  margin: 3px 0 0;
  font-size: 0.74rem;
  color: #5f5448;
}
.actor-box__actions {
  flex: none;
}
.tag {
  font-size: 0.64rem;
  border-radius: 999px;
  background: #efe6d3;
  color: #6a5125;
  padding: 1px 6px;
  margin-left: 5px;
  white-space: nowrap;
}
.tag--muted {
  background: #ece7df;
  color: #665d53;
}
.notice {
  border-radius: 8px;
  padding: 7px 9px;
  font-size: 0.78rem;
}
.notice--muted {
  background: #f2ede4;
  color: #5d5348;
  border: 1px solid #e0d7c9;
}
.fallback-editor {
  background: #faf5ec;
  border: 1px solid #e9dfd0;
  border-radius: 10px;
  padding: 9px 10px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.fallback-editor__title {
  font-size: 0.78rem;
  color: #4b4137;
}
.fallback-editor__controls {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 6px;
}
.fallback-editor__controls .field {
  min-width: 130px;
}
.fallback-editor__controls select {
  min-height: 36px;
  border-radius: 8px;
  border: 1px solid #d6cbbc;
  background: #fff;
  padding: 4px 6px;
  font: inherit;
  color: #2b2118;
}
.fallback-editor__arrow {
  padding-bottom: 8px;
  color: #5f5448;
}
.fallback-editor__current {
  margin: 0;
  font-size: 0.72rem;
  color: #6a5f53;
  line-height: 1.4;
}
</style>
