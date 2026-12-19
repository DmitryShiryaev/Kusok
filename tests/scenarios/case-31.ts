import { describe, expect, it } from 'vitest'
import { occupiedCount } from '../../src/core'
import { baseState, claimSlices, closeEarly, money } from '../helpers'
import {
  countOccurrences,
  renderBoard,
  renderMoneyPanel,
  screenText,
} from './screen'

describe('CASES №31: жадность не оптимальна M4+P4+Mu2+BBQ2', () => {
  it('одна пицца 8 (M4+P4) в заказе, две одиночные половины 2/8 отменены', async () => {
    let state = baseState()
    const eaters = ['anya', 'borya', 'vera']
    let index = 0
    for (const [flavor, count] of [
      ['margherita', 4],
      ['pepperoni', 4],
      ['mushroom', 2],
      ['bbq_chicken', 2],
    ] as const) {
      for (let i = 0; i < count; i += 1) {
        state = claimSlices(state, eaters[index % eaters.length]!, flavor, 1)
        index += 1
      }
    }
    expect(state.gathering.pizzas).toHaveLength(3)

    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.result?.orderedPizzaIds).toEqual(['p01'])
    const ordered = state.gathering.pizzas.find((pizza) => pizza.status === 'ORDERED')!
    expect(occupiedCount(ordered)).toBe(8)
    const cancelled = state.gathering.pizzas.filter((pizza) => pizza.status === 'CANCELLED')
    expect(cancelled).toHaveLength(2)
    expect(cancelled.every((pizza) => pizza.halfB === null)).toBe(true)
    expect(cancelled.every((pizza) => pizza.cancelReason === 'underfilled')).toBe(true)
    expect(money(state).orderedPizzaIds).toHaveLength(1)

    const boardText = screenText(await renderBoard(state))
    expect(boardText).toContain('8/8 · заказ отправлен')
    expect(countOccurrences(boardText, 'В заказе')).toBe(1)
    expect(countOccurrences(boardText, 'Не набралась')).toBe(2)
    expect(boardText).toContain('Грибная · пустая вторая половина')
    expect(boardText).toContain('Цыплёнок барбекю · пустая вторая половина')
    const moneyText = screenText(await renderMoneyPanel(state))
    expect(moneyText).toContain('Набрано пицц 1')
  })
})
