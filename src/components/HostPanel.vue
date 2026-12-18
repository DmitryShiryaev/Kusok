<script setup lang="ts">
import { computed, ref } from 'vue'
import { MENU } from '../core/menu'
import type { AppState } from '../core/types'

const props = defineProps<{
  state: AppState
}>()

const emit = defineEmits<{
  (event: 'add-pizza', payload: { halfA: string; halfB: string }): void
  (event: 'add-participant', name: string): void
  (event: 'extend-deadline', deadline: number): void
  (event: 'close-early'): void
  (event: 'create-gathering', deadline: number): void
  (event: 'copy-summary'): void
  (event: 'copy-link'): void
}>()

const isOpen = computed(() => props.state.gathering.status === 'OPEN')
const confirmClose = ref(false)
const newWhole = ref('margherita')
const newHalfA = ref('margherita')
const newHalfB = ref('margherita')
const newParticipant = ref('')
const newDurationMinutes = ref('60')

const halfFlavors = computed(() => MENU.pizzas.filter((item) => item.half_allowed))
const rosterFull = computed(() => props.state.participants.length >= 30)
const isHost = computed(() => props.state.actorId === props.state.hostId)

function addWhole() {
  emit('add-pizza', { halfA: newWhole.value, halfB: newWhole.value })
}

function addHalves() {
  emit('add-pizza', { halfA: newHalfA.value, halfB: newHalfB.value })
}

function extend(minutes: number) {
  emit('extend-deadline', props.state.gathering.deadline + minutes * 60000)
}

function doCloseEarly() {
  confirmClose.value = false
  emit('close-early')
}

function addParticipant() {
  const name = newParticipant.value.trim()
  if (!name) return
  emit('add-participant', name)
  newParticipant.value = ''
}

function createGathering() {
  const minutes = Number(newDurationMinutes.value) || 60
  emit('create-gathering', props.state.now + minutes * 60000)
}
</script>

<template>
  <section v-if="isHost" class="host-panel card" aria-labelledby="host-title">
    <header class="host-panel__head">
      <h2 id="host-title">Панель хоста</h2>
      <span class="host-panel__hint">Аня — организатор, не спонсор</span>
    </header>

    <div class="host-grid">
      <div class="host-block">
        <h3>Добавить пиццу</h3>
        <label class="field">
          <span>Целиком (гавайская — только так)</span>
          <select v-model="newWhole" :disabled="!isOpen">
            <option v-for="item in MENU.pizzas" :key="item.id" :value="item.id">
              {{ item.name }} — {{ item.price }} ₽{{ item.vegetarian ? ' · вег' : '' }}
            </option>
          </select>
        </label>
        <button type="button" class="btn btn--primary btn--small" :disabled="!isOpen" @click="addWhole">
          Добавить целиком
        </button>

        <label class="field">
          <span>Левая половина</span>
          <select v-model="newHalfA" :disabled="!isOpen">
            <option v-for="item in halfFlavors" :key="item.id" :value="item.id">
              {{ item.name }} — половинка {{ item.price / 2 }} ₽
            </option>
          </select>
        </label>
        <label class="field">
          <span>Правая половина</span>
          <select v-model="newHalfB" :disabled="!isOpen">
            <option v-for="item in halfFlavors" :key="item.id" :value="item.id">
              {{ item.name }} — половинка {{ item.price / 2 }} ₽
            </option>
          </select>
        </label>
        <button type="button" class="btn btn--primary btn--small" :disabled="!isOpen" @click="addHalves">
          Добавить половинами
        </button>
      </div>

      <div class="host-block">
        <h3>Дедлайн и закрытие</h3>
        <p class="host-note">
          Сейчас дедлайн: <strong>{{ new Date(state.gathering.deadline).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) }}</strong>.
          Продлить можно только вперёд, пока сбор открыт.
        </p>
        <div class="host-actions">
          <button type="button" class="btn btn--ghost btn--small" :disabled="!isOpen" @click="extend(15)">
            Продлить +15 мин
          </button>
          <button type="button" class="btn btn--ghost btn--small" :disabled="!isOpen" @click="extend(30)">
            Продлить +30 мин
          </button>
        </div>
        <button
          v-if="isOpen"
          type="button"
          class="btn btn--danger btn--small"
          @click="confirmClose = true"
        >
          Закрыть сбор досрочно
        </button>
        <div v-if="confirmClose" class="confirm-box" role="alertdialog" aria-label="Подтверждение досрочного закрытия">
          <p>
            Закрыть сбор сейчас? Заказ уйдёт с набранными пиццами, фолбэк сработает один раз, суммы заморозятся.
          </p>
          <div class="confirm-box__actions">
            <button type="button" class="btn btn--danger btn--small" @click="doCloseEarly">
              Да, закрыть
            </button>
            <button type="button" class="btn btn--ghost btn--small" @click="confirmClose = false">
              Нет
            </button>
          </div>
        </div>
        <button
          v-if="!isOpen"
          type="button"
          class="btn btn--primary btn--small"
          @click="emit('copy-summary')"
        >
          Скопировать сводку в чат
        </button>
        <button type="button" class="btn btn--ghost btn--small" @click="emit('copy-link')">
          Скопировать ссылку на сбор
        </button>
        <div v-if="!isOpen" class="new-gathering">
          <p class="host-note">
            Новый сбор: тот же ростер ({{ state.participants.length }} из 30, все активны), пиццы
            с нуля, копилка офиса сохраняется.
          </p>
          <label class="field">
            <span>Дедлайн нового сбора</span>
            <select v-model="newDurationMinutes">
              <option value="30">через 30 минут</option>
              <option value="60">через 60 минут</option>
              <option value="120">через 2 часа</option>
            </select>
          </label>
          <button type="button" class="btn btn--primary btn--small" @click="createGathering">
            Создать новый сбор
          </button>
        </div>
      </div>

      <div class="host-block">
        <h3>Участники <span class="host-count">{{ state.participants.length }}/30</span></h3>
        <p class="host-note">
          Базовый ростер — из data/people.json. Можно добавить до 30 без правки кода.
        </p>
        <form class="roster-form" @submit.prevent="addParticipant">
          <label class="field">
            <span>Имя нового участника</span>
            <input
              v-model="newParticipant"
              type="text"
              maxlength="40"
              placeholder="Например, Саша"
              :disabled="!isOpen || rosterFull"
            />
          </label>
          <button
            type="submit"
            class="btn btn--primary btn--small"
            :disabled="!isOpen || rosterFull || !newParticipant.trim()"
          >
            Добавить
          </button>
        </form>
        <p v-if="rosterFull" class="host-note">Лимит ростера 30 участников достигнут.</p>
      </div>
    </div>
  </section>
  <div v-else class="host-hint card">
    Панель хоста доступна только Ане. Переключите персону на «Аня (хост)», чтобы управлять пиццами,
    дедлайном и ростером.
  </div>
</template>

<style scoped>
.host-panel {
  padding: 14px;
}
.host-panel__head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 4px 10px;
  margin-bottom: 10px;
}
.host-panel__head h2 {
  margin: 0;
  font-size: 1.08rem;
}
.host-panel__hint {
  font-size: 0.74rem;
  color: #5f5448;
}
.host-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
}
.host-block {
  background: #faf6ef;
  border: 1px solid #ece3d6;
  border-radius: 12px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}
.host-block h3 {
  margin: 0 0 2px;
  font-size: 0.9rem;
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 6px;
}
.host-count {
  font-size: 0.72rem;
  color: #5f5448;
  font-weight: 500;
}
.host-note {
  margin: 0;
  font-size: 0.74rem;
  color: #6a5f53;
  line-height: 1.4;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 0.72rem;
  color: #6a5f53;
  min-width: 0;
}
.field select,
.field input {
  width: 100%;
  min-height: 36px;
  border-radius: 8px;
  border: 1px solid #d6cbbc;
  background: #fff;
  padding: 4px 7px;
  font: inherit;
  color: #2b2118;
  box-sizing: border-box;
}
.host-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.new-gathering {
  border-top: 1px dashed #e0d6c7;
  padding-top: 8px;
  margin-top: 2px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.roster-form {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 6px;
}
.roster-form .field {
  flex: 1;
  min-width: 130px;
}
.host-hint {
  padding: 12px 14px;
  font-size: 0.8rem;
  color: #6a5f53;
}
</style>
