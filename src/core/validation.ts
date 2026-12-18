import { MENU, MIN_SLICES_TO_ORDER, getMenuPizza, validateFlavors } from './menu'
import { computeFirstClaimAt, packPizzas } from './packing'
import type { AppState, Claim, Pizza } from './types'

const GATHERING_STATUSES = ['OPEN', 'CLOSED_ORDER', 'CLOSED_NO_ORDER']
const PIZZA_STATUSES = ['ACTIVE', 'CANCELLED', 'ORDERED']
const PARTICIPANT_STATUSES = ['ACTIVE', 'LEFT']
const CANCEL_REASONS = ['underfilled', 'no_order']

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object'
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function normalizePizza(pizza: Pizza) {
  return {
    id: pizza.id,
    halfA: pizza.halfA,
    halfB: pizza.halfB,
    status: pizza.status,
    cancelReason: pizza.cancelReason ?? null,
    slices: pizza.slices.map((slice) => ({
      index: slice.index,
      ownerId: slice.ownerId,
      claimId: slice.claimId ?? null,
    })),
  }
}

function occupiedOf(pizza: Pizza): number {
  return pizza.slices.reduce((sum, slice) => (slice.ownerId ? sum + 1 : sum), 0)
}

export function isValidState(value: unknown): value is AppState {
  if (!isRecord(value)) return false
  const state = value
  if (state.schemaVersion !== 3) return false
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
  if (!isFiniteNumber(gathering.nextLogSeq) || gathering.nextLogSeq < 1) return false
  if (!isFiniteNumber(gathering.nextClaimSeq) || gathering.nextClaimSeq < 1) return false
  if (!Array.isArray(gathering.log)) return false
  if (!Array.isArray(gathering.pizzas)) return false
  if (!Array.isArray(gathering.claims)) return false
  if (!isRecord(gathering.firstClaimAt)) return false
  if (!Array.isArray(gathering.movedClaimIds)) return false
  if (!gathering.movedClaimIds.every((id) => typeof id === 'string')) return false

  if (gathering.status === 'OPEN') {
    if (gathering.closedAt !== null || gathering.result !== null) return false
  } else {
    if (!isFiniteNumber(gathering.closedAt)) return false
    if (!isRecord(gathering.result)) return false
    if (gathering.result.status !== gathering.status) return false
    if (!isRecord(gathering.result.money)) return false
  }

  const claims: Claim[] = []
  const claimIds = new Set<string>()
  for (const raw of gathering.claims) {
    if (!isRecord(raw)) return false
    if (typeof raw.id !== 'string' || raw.id.length === 0 || claimIds.has(raw.id)) {
      return false
    }
    if (typeof raw.ownerId !== 'string' || !participantIds.has(raw.ownerId)) return false
    if (typeof raw.flavor !== 'string' || !getMenuPizza(raw.flavor)) return false
    if (!isFiniteNumber(raw.claimedAt)) return false
    claimIds.add(raw.id)
    claims.push({
      id: raw.id,
      ownerId: raw.ownerId,
      flavor: raw.flavor,
      claimedAt: raw.claimedAt,
    })
  }

  const expectedFirst = computeFirstClaimAt(claims)
  const storedFirst = gathering.firstClaimAt
  const storedKeys = Object.keys(storedFirst)
  if (storedKeys.length !== Object.keys(expectedFirst).length) return false
  for (const key of storedKeys) {
    if (!isFiniteNumber(storedFirst[key]) || storedFirst[key] !== expectedFirst[key]) {
      return false
    }
  }

  const pizzaIds = new Set<string>()
  const placedClaims = new Map<string, { ownerId: string; flavor: string }>()
  for (const raw of gathering.pizzas) {
    if (!isRecord(raw)) return false
    const pizza = raw as unknown as Pizza
    if (typeof pizza.id !== 'string' || pizzaIds.has(pizza.id)) return false
    pizzaIds.add(pizza.id)
    if (!PIZZA_STATUSES.includes(pizza.status)) return false
    if (pizza.halfA !== null && typeof pizza.halfA !== 'string') return false
    if (pizza.halfB !== null && typeof pizza.halfB !== 'string') return false
    if (!validateFlavors(pizza.halfA, pizza.halfB, MENU).ok) return false
    if (!Array.isArray(pizza.slices) || pizza.slices.length !== 8) return false
    for (let index = 0; index < pizza.slices.length; index += 1) {
      const rawSlice = pizza.slices[index]
      if (!isRecord(rawSlice)) return false
      if (rawSlice.index !== index) return false
      if (rawSlice.ownerId !== null) {
        if (typeof rawSlice.ownerId !== 'string' || !participantIds.has(rawSlice.ownerId)) {
          return false
        }
        if (rawSlice.claimId !== null && typeof rawSlice.claimId !== 'string') return false
        const flavor = index >= 4 ? pizza.halfA : pizza.halfB
        if (!flavor) return false
        if (gathering.status === 'OPEN') {
          if (typeof rawSlice.claimId !== 'string') return false
          const claim = claims.find((item) => item.id === rawSlice.claimId)
          if (!claim || claim.ownerId !== rawSlice.ownerId || claim.flavor !== flavor) {
            return false
          }
        } else if (pizza.status === 'ORDERED') {
          if (typeof rawSlice.claimId !== 'string') return false
          if (placedClaims.has(rawSlice.claimId)) return false
          placedClaims.set(rawSlice.claimId, { ownerId: rawSlice.ownerId, flavor })
        }
      } else if (rawSlice.claimId !== null && rawSlice.claimId !== undefined) {
        return false
      }
    }
    const occupied = occupiedOf(pizza)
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
      if (occupied === 0) return false
    }
  }

  if (gathering.status === 'OPEN') {
    const expected = packPizzas(claims, expectedFirst, MENU)
    if (expected.length !== gathering.pizzas.length) return false
    for (let index = 0; index < expected.length; index += 1) {
      const left = normalizePizza(expected[index] as Pizza)
      const right = normalizePizza(gathering.pizzas[index] as Pizza)
      if (JSON.stringify(left) !== JSON.stringify(right)) return false
    }
  } else {
    const expectedClaims = new Map<string, { ownerId: string; flavor: string }>()
    for (const claim of claims) {
      const placed = placedClaims.get(claim.id)
      if (!placed) return false
      if (placed.ownerId !== claim.ownerId || placed.flavor !== claim.flavor) return false
      expectedClaims.set(claim.id, placed)
    }
    if (expectedClaims.size !== placedClaims.size) return false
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
