import { describe, expect, it } from 'vitest'
import { occupiedCount } from '../../src/core'
import { apply, baseState, claimSlices, closeEarly, money } from '../helpers'
import { renderBoard, screenText } from './screen'

const EATERS = ['anya', 'borya', 'vera'] as const

function addFlavor(state: ReturnType<typeof baseState>, flavor: string, count: number, offset: number) {
  let next = state
  for (let i = 0; i < count; i += 1) {
    next = claimSlices(next, EATERS[(offset + i) % EATERS.length]!, flavor, 1)
  }
  return next
}

describe('CASES №29: порядок кликов P2+Mu2+M4 не даёт ложный NO_ORDER', () => {
  it('приоритет P: M4+P2=6 в заказе, Mu2 отменена', async () => {
    let state = baseState()
    state = addFlavor(state, 'pepperoni', 2, 0)
    state = apply(state, { type: 'SET_TIME', to: state.now + 1000 })
    state = addFlavor(state, 'mushroom', 2, 2)
    state = apply(state, { type: 'SET_TIME', to: state.now + 1000 })
    state = addFlavor(state, 'margherita', 4, 4)
    expect(state.gathering.pizzas).toHaveLength(2)

    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.result?.orderedPizzaIds).toEqual(['p01'])
    const p01 = state.gathering.pizzas[0]!
    expect(p01.status).toBe('ORDERED')
    expect([p01.halfA, p01.halfB].sort()).toEqual(['margherita', 'pepperoni'])
    expect(occupiedCount(p01)).toBe(6)
    const mushroom = state.gathering.pizzas.find((pizza) => pizza.halfA === 'mushroom')!
    expect(mushroom.status).toBe('CANCELLED')
    expect(mushroom.cancelReason).toBe('underfilled')
    expect(money(state).orderedPizzaIds).toEqual(['p01'])

    const boardText = screenText(await renderBoard(state))
    expect(boardText).toContain('В заказе')
    expect(boardText).toContain('6/8 · заказ отправлен')
    expect(boardText).toContain('Не набралась')
  })

  it('приоритет Mu (раньше по firstClaimAt): M4+Mu2=6 в заказе, P2 отменена', async () => {
    let state = baseState()
    state = addFlavor(state, 'mushroom', 2, 0)
    state = apply(state, { type: 'SET_TIME', to: state.now + 1000 })
    state = addFlavor(state, 'pepperoni', 2, 2)
    state = apply(state, { type: 'SET_TIME', to: state.now + 1000 })
    state = addFlavor(state, 'margherita', 4, 4)

    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.result?.orderedPizzaIds).toEqual(['p01'])
    const p01 = state.gathering.pizzas[0]!
    expect([p01.halfA, p01.halfB].sort()).toEqual(['margherita', 'mushroom'])
    expect(occupiedCount(p01)).toBe(6)
    const pepperoni = state.gathering.pizzas.find((pizza) => pizza.halfA === 'pepperoni')!
    expect(pepperoni.status).toBe('CANCELLED')
    expect(pepperoni.cancelReason).toBe('underfilled')

    const boardText = screenText(await renderBoard(state))
    expect(boardText).toContain('Маргарита / Грибная')
    expect(boardText).toContain('6/8 · заказ отправлен')
    expect(boardText).toContain('Не набралась')
  })
})
