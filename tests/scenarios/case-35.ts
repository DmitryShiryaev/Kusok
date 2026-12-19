import { describe, expect, it } from 'vitest'
import { compareIds, sliceFlavorId } from '../../src/core'
import { baseState, claimSlices, closeEarly, money } from '../helpers'
import { renderBoard, renderMoneyPanel, screenText } from './screen'

const CLICKS: Array<[string, string]> = [
  ['anya', 'margherita'],
  ['borya', 'margherita'],
  ['vera', 'margherita'],
  ['dasha', 'margherita'],
  ['vera', 'mushroom'],
  ['dasha', 'mushroom'],
  ['anya', 'pepperoni'],
  ['borya', 'pepperoni'],
]

const PERMUTATIONS: number[][] = [
  [0, 1, 2, 3, 4, 5, 6, 7],
  [7, 6, 5, 4, 3, 2, 1, 0],
  [4, 0, 6, 2, 5, 1, 7, 3],
  [6, 4, 2, 0, 7, 5, 3, 1],
  [3, 7, 1, 5, 0, 4, 2, 6],
]

function normalizedBoard(state: ReturnType<typeof baseState>) {
  return state.gathering.pizzas.map((pizza) => ({
    id: pizza.id,
    halfA: pizza.halfA,
    halfB: pizza.halfB,
    status: pizza.status,
    cancelReason: pizza.cancelReason ?? null,
    slices: pizza.slices.map((slice) => ({
      index: slice.index,
      ownerId: slice.ownerId,
      flavor: sliceFlavorId(pizza, slice.index),
    })),
  }))
}

function clickSequence(order: number[]) {
  let state = baseState()
  for (const index of order) {
    const [actor, flavor] = CLICKS[index]!
    state = claimSlices(state, actor, flavor!, 1)
  }
  return state
}

describe('CASES №35: детерминизм при равных долях и firstClaimAt', () => {
  it('перестановка кликов с тем же временем даёт ту же доску (p01…), срезы и денежный итог', async () => {
    const states = PERMUTATIONS.map((order) => clickSequence(order))
    const normalizedOpen = states.map((state) => normalizedBoard(state))
    for (const board of normalizedOpen) {
      expect(board).toEqual(normalizedOpen[0])
    }
    expect(normalizedOpen[0]?.map((pizza) => pizza.id)).toEqual(['p01', 'p02'])

    const closedStates = states.map((state) => closeEarly(state))
    const normalizedClosed = closedStates.map((state) => normalizedBoard(state))
    const finalMoney = closedStates.map((state) => JSON.stringify(money(state)))
    for (let index = 1; index < closedStates.length; index += 1) {
      expect(normalizedClosed[index]).toEqual(normalizedClosed[0])
      expect(finalMoney[index]).toBe(finalMoney[0])
      expect(closedStates[index]?.gathering.result?.orderedPizzaIds).toEqual(['p01'])
      expect(closedStates[index]?.gathering.result?.cancelledPizzaIds).toEqual(['p02'])
    }

    // Приоритет равных долей по id: mushroom < pepperoni, поэтому M4+Mu2=6 в заказе.
    expect(compareIds('mushroom', 'pepperoni')).toBeLessThan(0)
    const first = closedStates[0]!
    expect(first.gathering.status).toBe('CLOSED_ORDER')
    expect(first.gathering.pizzas[0]).toMatchObject({
      id: 'p01',
      halfA: 'margherita',
      halfB: 'mushroom',
      status: 'ORDERED',
    })
    expect(first.gathering.pizzas[1]?.status).toBe('CANCELLED')
    expect(money(first).orderedPizzaIds).toEqual(['p01'])

    // claimId уникален, каждый срез ссылается на свою заявку (сортировка owner→claimId).
    for (const state of states) {
      const ids = state.gathering.claims.map((claim) => claim.id)
      expect(new Set(ids).size).toBe(ids.length)
      expect(ids).toHaveLength(8)
    }

    const boardText = screenText(await renderBoard(first))
    expect(boardText).toContain('Маргарита / Грибная')
    expect(boardText).toContain('В заказе')
    expect(boardText).toContain('6/8 · заказ отправлен')
    expect(boardText).toContain('Не набралась')
    const moneyText = screenText(await renderMoneyPanel(first))
    expect(moneyText).toContain('Итог заказа')
    expect(moneyText).toContain('долг заморожен')
  })
})
