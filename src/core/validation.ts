import type { AppState } from './types'

const GATHERING_STATUSES = ['OPEN', 'CLOSED_ORDER', 'CLOSED_NO_ORDER']
const PIZZA_STATUSES = ['ACTIVE', 'CANCELLED', 'ORDERED']

export function isValidState(value: unknown): value is AppState {
  if (!value || typeof value !== 'object') return false
  const state = value as Partial<AppState>
  if (state.schemaVersion !== 1) return false
  if (typeof state.now !== 'number' || !Number.isFinite(state.now)) return false
  if (typeof state.actorId !== 'string' || typeof state.hostId !== 'string') return false
  if (!Array.isArray(state.participants) || state.participants.length === 0) return false
  if (!state.participants.every((p) => p && typeof p.id === 'string' && typeof p.name === 'string')) {
    return false
  }
  if (typeof state.nextParticipantSeq !== 'number') return false
  const gathering = state.gathering
  if (!gathering || typeof gathering !== 'object') return false
  if (!GATHERING_STATUSES.includes(gathering.status)) return false
  if (typeof gathering.deadline !== 'number' || typeof gathering.createdAt !== 'number') return false
  if (!Array.isArray(gathering.pizzas) || !Array.isArray(gathering.log)) return false
  if (typeof gathering.nextPizzaSeq !== 'number' || typeof gathering.nextLogSeq !== 'number') {
    return false
  }
  for (const pizza of gathering.pizzas) {
    if (!pizza || typeof pizza.id !== 'string') return false
    if (!PIZZA_STATUSES.includes(pizza.status)) return false
    if (typeof pizza.halfA !== 'string' || typeof pizza.halfB !== 'string') return false
    if (!Array.isArray(pizza.slices) || pizza.slices.length !== 8) return false
  }
  const bank = state.bank
  if (!bank || typeof bank.totalKopecks !== 'number' || !Array.isArray(bank.contributions)) {
    return false
  }
  return true
}
