import { MIN_SLICES_TO_ORDER, getMenuPizza, validateFlavors } from './menu'
import type { AppState } from './types'

const GATHERING_STATUSES = ['OPEN', 'CLOSED_ORDER', 'CLOSED_NO_ORDER']
const PIZZA_STATUSES = ['ACTIVE', 'CANCELLED', 'ORDERED']
const PARTICIPANT_STATUSES = ['ACTIVE', 'LEFT']
const CANCEL_REASONS = ['host', 'underfilled', 'no_order']

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object'
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

export function isValidState(value: unknown): value is AppState {
  if (!isRecord(value)) return false
  const state = value
  if (state.schemaVersion !== 2) return false
  if (!isFiniteNumber(state.now)) return false
  if (typeof state.actorId !== 'string' || typeof state.hostId !== 'string') return false

  if (!Array.isArray(state.participants)) return false
  if (state.participants.length < 3 || state.participants.length > 30) return false
  const participantIds = new Set<string>()
  for (const raw of state.participants) {
    if (!isRecord(raw)) return false
    const person = raw
    if (typeof person.id !== 'string' || person.id.length === 0) return false
    if (typeof person.name !== 'string' || person.name.trim().length === 0) return false
    if (typeof person.color !== 'string' || person.color.length === 0) return false
    if (!PARTICIPANT_STATUSES.includes(person.status as string)) return false
    if (participantIds.has(person.id)) return false
    participantIds.add(person.id)
    if (person.fallback !== null) {
      if (!isRecord(person.fallback)) return false
      const from = person.fallback.fromFlavor
      const to = person.fallback.toFlavor
      if (typeof from !== 'string' || typeof to !== 'string' || from === to) return false
      if (!getMenuPizza(from) || !getMenuPizza(to)) return false
    }
  }
  if (!participantIds.has(state.actorId) || !participantIds.has(state.hostId)) return false
  if (!isFiniteNumber(state.nextParticipantSeq) || state.nextParticipantSeq < 1) return false
  if (!isFiniteNumber(state.nextGatheringSeq) || state.nextGatheringSeq < 1) return false

  const gathering = state.gathering
  if (!isRecord(gathering)) return false
  if (!GATHERING_STATUSES.includes(gathering.status as string)) return false
  if (!isFiniteNumber(gathering.createdAt) || !isFiniteNumber(gathering.deadline)) return false
  if (typeof gathering.id !== 'string' || gathering.id.length === 0) return false
  if (!isFiniteNumber(gathering.nextPizzaSeq) || gathering.nextPizzaSeq < 1) return false
  if (!isFiniteNumber(gathering.nextLogSeq) || gathering.nextLogSeq < 1) return false
  if (!Array.isArray(gathering.log)) return false
  if (!Array.isArray(gathering.pizzas)) return false

  if (gathering.status === 'OPEN') {
    if (gathering.closedAt !== null || gathering.result !== null) return false
  } else {
    if (!isFiniteNumber(gathering.closedAt)) return false
    if (!isRecord(gathering.result)) return false
    if (gathering.result.status !== gathering.status) return false
    if (!isRecord(gathering.result.money)) return false
  }

  const pizzaIds = new Set<string>()
  for (const raw of gathering.pizzas) {
    if (!isRecord(raw)) return false
    const pizza = raw
    if (typeof pizza.id !== 'string' || pizzaIds.has(pizza.id)) return false
    pizzaIds.add(pizza.id)
    if (!PIZZA_STATUSES.includes(pizza.status as string)) return false
    if (typeof pizza.halfA !== 'string' || typeof pizza.halfB !== 'string') return false
    if (!validateFlavors(pizza.halfA, pizza.halfB).ok) return false
    if (!Array.isArray(pizza.slices) || pizza.slices.length !== 8) return false
    for (let index = 0; index < pizza.slices.length; index += 1) {
      const rawSlice = pizza.slices[index]
      if (!isRecord(rawSlice)) return false
      if (rawSlice.index !== index) return false
      if (rawSlice.ownerId !== null) {
        if (typeof rawSlice.ownerId !== 'string' || !participantIds.has(rawSlice.ownerId)) {
          return false
        }
      }
    }
    const occupied = pizza.slices.filter(
      (slice) => isRecord(slice) && slice.ownerId !== null,
    ).length
    if (pizza.status === 'CANCELLED') {
      if (occupied !== 0) return false
      if (!CANCEL_REASONS.includes(pizza.cancelReason as string)) return false
    }
    if (pizza.status === 'ORDERED') {
      if (gathering.status !== 'CLOSED_ORDER') return false
      if (occupied < MIN_SLICES_TO_ORDER) return false
    }
    if (pizza.status === 'ACTIVE') {
      if (gathering.status !== 'OPEN') return false
      // Доска генерируется из выбранных кусков: пустых активных пицц не бывает.
      if (occupied === 0) return false
    }
  }

  const bank = state.bank
  if (!isRecord(bank)) return false
  if (!isFiniteNumber(bank.totalKopecks) || bank.totalKopecks < 0) return false
  if (!Array.isArray(bank.contributions)) return false
  let contributionsSum = 0
  for (const raw of bank.contributions) {
    if (!isRecord(raw)) return false
    if (typeof raw.id !== 'string' || typeof raw.gatheringId !== 'string') return false
    if (!isFiniteNumber(raw.amountKopecks) || raw.amountKopecks < 0) return false
    if (!isFiniteNumber(raw.closedAt)) return false
    contributionsSum += raw.amountKopecks
  }
  if (contributionsSum !== bank.totalKopecks) return false

  return true
}
