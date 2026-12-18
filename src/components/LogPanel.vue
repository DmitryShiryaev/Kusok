<script setup lang="ts">
import { computed } from 'vue'
import { formatKopecksExact } from '../core/format'
import type { AppState, LogEntry } from '../core/types'

const props = defineProps<{
  state: AppState
}>()

const entries = computed<LogEntry[]>(() => [...props.state.gathering.log].reverse())

function personName(personId: string): string {
  return props.state.participants.find((person) => person.id === personId)?.name ?? personId
}

function timeText(at: number): string {
  try {
    return new Date(at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

function deltaText(deltaKopecks: number): string {
  const sign = deltaKopecks >= 0 ? '+' : '−'
  return `${sign}${formatKopecksExact(Math.abs(deltaKopecks))}`
}

const kindLabel: Record<string, string> = {
  claim: 'кусок',
  release: 'кусок',
  leave: 'участник',
  rejoin: 'участник',
  repack: 'пересборка',
  fallback: 'фолбэк',
  'fallback-setting': 'фолбэк',
  host: 'хост',
  participant: 'ростер',
  close: 'закрытие',
  bank: 'копилка',
}
</script>

<template>
  <section class="log-panel card" aria-labelledby="log-title">
    <header class="log-panel__head">
      <h2 id="log-title">Журнал и объяснение сумм</h2>
      <span class="log-panel__hint">почему сумма изменилась</span>
    </header>
    <ol class="log-list">
      <li v-for="entry in entries" :key="entry.id" class="log-item" :class="`log-item--${entry.kind}`">
        <span class="log-item__time">{{ timeText(entry.at) }}</span>
        <span class="log-item__kind">{{ kindLabel[entry.kind] ?? entry.kind }}</span>
        <span class="log-item__text">
          {{ entry.text }}
          <span v-if="entry.moves && entry.moves.length > 0" class="log-item__moves-count">
            перемещений: {{ entry.moves.length }}
          </span>
        </span>
        <span v-if="entry.changes && entry.changes.length > 0" class="log-item__changes">
          <span v-for="change in entry.changes" :key="change.personId" class="delta-chip">
            {{ personName(change.personId) }} {{ deltaText(change.deltaKopecks) }}
          </span>
        </span>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.log-panel {
  padding: 14px;
}
.log-panel__head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: baseline;
  gap: 4px 10px;
  margin-bottom: 8px;
}
.log-panel__head h2 {
  margin: 0;
  font-size: 1.08rem;
}
.log-panel__hint {
  font-size: 0.74rem;
  color: #5f5448;
}
.log-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
  max-height: 340px;
  overflow-y: auto;
}
.log-item {
  display: grid;
  grid-template-columns: auto auto 1fr;
  align-items: baseline;
  gap: 2px 6px;
  font-size: 0.76rem;
  padding: 5px 7px;
  border-radius: 8px;
  background: #faf6ef;
  color: #40372e;
}
.log-item--close,
.log-item--bank {
  background: #f2ecdf;
}
.log-item--fallback,
.log-item--repack {
  background: #fff4e1;
}
.log-item__time {
  color: #5e5348;
  font-variant-numeric: tabular-nums;
  font-size: 0.7rem;
}
.log-item__kind {
  font-size: 0.63rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: #554b40;
  background: #ece4d6;
  border-radius: 999px;
  padding: 1px 5px;
  white-space: nowrap;
}
.log-item__text {
  grid-column: 3;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.log-item__changes {
  grid-column: 3;
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  margin-top: 2px;
}
.log-item__moves-count {
  display: inline-block;
  margin-left: 4px;
  font-size: 0.66rem;
  font-weight: 700;
  color: #7a5310;
  background: #f6e2ad;
  border-radius: 999px;
  padding: 1px 5px;
  white-space: nowrap;
}
.delta-chip {
  font-size: 0.68rem;
  background: #e9f2e6;
  color: #265a30;
  border-radius: 999px;
  padding: 1px 6px;
  white-space: nowrap;
}
</style>
