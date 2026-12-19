import { describe, expect, it } from 'vitest'
import { assertInvariants, type AppState } from '../src/core'
import { as, baseState, claimSlices, closeEarly } from './helpers'

function expectViolation(mutator: (state: AppState) => void): void {
  const state = structuredClone(validOpen())
  mutator(state)
  expect(() => assertInvariants(state)).toThrow(/Инварианты состояния нарушены/)
}

function validOpen(): AppState {
  let state = baseState()
  state = claimSlices(state, 'anya', 'margherita', 2)
  state = claimSlices(state, 'borya', 'margherita', 2)
  state = claimSlices(state, 'vera', 'margherita', 2)
  state = as(state, 'borya')
  return state
}

function validClosedOrder(): AppState {
  return closeEarly(validOpen())
}

describe('assertInvariants', () => {
  it('валидные OPEN/CLOSED не бросает и не мутирует state', () => {
    const open = validOpen()
    const snapshotOpen = structuredClone(open)
    expect(() => assertInvariants(open)).not.toThrow()
    expect(open).toEqual(snapshotOpen)

    const closed = validClosedOrder()
    const snapshotClosed = structuredClone(closed)
    expect(() => assertInvariants(closed)).not.toThrow()
    expect(closed).toEqual(snapshotClosed)
  })

  it('ловит нарушения ростера и участников', () => {
    expectViolation((state) => {
      state.participants[1]!.id = state.participants[0]!.id
    })
    expectViolation((state) => {
      state.actorId = 'ghost'
    })
    expectViolation((state) => {
      state.participants = state.participants.slice(0, 2)
    })
    expectViolation((state) => {
      state.participants[0]!.status = 'LEFT'
    })
  })

  it('ловит нарушения claims, firstClaimAt и привязки срезов', () => {
    expectViolation((state) => {
      state.gathering.claims[1]!.id = state.gathering.claims[0]!.id
    })
    expectViolation((state) => {
      state.gathering.firstClaimAt.margherita = 1
    })
    expectViolation((state) => {
      const slice = state.gathering.pizzas[0]!.slices.find((item) => item.ownerId !== null)!
      slice.claimId = state.gathering.pizzas[0]!.slices.filter((item) => item.claimId)[1]!.claimId
    })
    expectViolation((state) => {
      const slice = state.gathering.pizzas[0]!.slices.find((item) => item.ownerId !== null)!
      slice.ownerId = 'ghost'
    })
  })

  it('ловит неканоническую доску OPEN и нарушения половин', () => {
    expectViolation((state) => {
      const pizza = state.gathering.pizzas[0]!
      if (pizza.halfA === 'margherita') pizza.halfA = 'mushroom'
    })
    expectViolation((state) => {
      state.gathering.pizzas.push({
        id: 'p99',
        halfA: 'hawaiian',
        halfB: 'margherita',
        status: 'ACTIVE',
        slices: Array.from({ length: 8 }, (_, index) => ({
          index,
          ownerId: null,
          claimId: null,
        })),
      })
    })
    expectViolation((state) => {
      state.gathering.pizzas[0]!.slices[0]!.index = 1
    })
  })

  it('ловит нарушения закрытого сбора (ORDERED/CANCELLED/NO_ORDER)', () => {
    const closed = validClosedOrder()
    const orderedBroken = structuredClone(closed)
    const ordered = orderedBroken.gathering.pizzas.find((pizza) => pizza.status === 'ORDERED')!
    const slice = ordered.slices.find((item) => item.ownerId !== null)!
    slice.ownerId = null
    slice.claimId = null
    expect(() => assertInvariants(orderedBroken)).toThrow(/Инварианты состояния нарушены/)

    const cancelledWithOwner = structuredClone(closed)
    cancelledWithOwner.gathering.pizzas[0]!.status = 'CANCELLED'
    cancelledWithOwner.gathering.pizzas[0]!.cancelReason = 'underfilled'
    expect(() => assertInvariants(cancelledWithOwner)).toThrow(/Инварианты состояния нарушены/)

    const empty = closeEarly(baseState())
    const noOrderBroken = structuredClone(empty)
    noOrderBroken.gathering.result!.eaters = ['anya']
    expect(() => assertInvariants(noOrderBroken)).toThrow(/Инварианты состояния нарушены/)

    const noOrderMoney = structuredClone(empty)
    noOrderMoney.gathering.result!.money.bankContributionKopecks = 1
    expect(() => assertInvariants(noOrderMoney)).toThrow(/Инварианты состояния нарушены/)
  })

  it('ловит нарушения денег и копилки', () => {
    const closed = validClosedOrder()
    const badMoney = structuredClone(closed)
    badMoney.gathering.result!.money.sumPayableKopecks += 1
    expect(() => assertInvariants(badMoney)).toThrow(/Инварианты состояния нарушены/)

    const badBank = structuredClone(closed)
    badBank.bank.totalKopecks += 1
    expect(() => assertInvariants(badBank)).toThrow(/Инварианты состояния нарушены/)

    const badDelivery = structuredClone(closed)
    badDelivery.gathering.result!.money.deliveryTotalKopecks = 0
    expect(() => assertInvariants(badDelivery)).toThrow(/Инварианты состояния нарушены/)
  })
})
