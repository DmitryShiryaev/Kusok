import { describe, expect, it } from 'vitest'
import { occupiedCount } from '../../src/core'
import { baseState, claimSlices, closeEarly, money } from '../helpers'
import {
  countOccurrences,
  renderBoard,
  renderMoneyPanel,
  screenText,
} from './screen'

describe('CASES №28: M4+P4+Mu2 — каноническая упаковка, не NO_ORDER', () => {
  it('M4+P4 = 8 в заказе, Mu2 — одиночная половина 2/8 отменена', async () => {
    let state = baseState()
    const eaters = ['anya', 'borya', 'vera', 'dasha']
    let index = 0
    for (const [flavor, count] of [
      ['margherita', 4],
      ['pepperoni', 4],
      ['mushroom', 2],
    ] as const) {
      for (let i = 0; i < count; i += 1) {
        state = claimSlices(state, eaters[index % eaters.length]!, flavor, 1)
        index += 1
      }
    }
    expect(state.gathering.pizzas).toHaveLength(2)
    const p01 = state.gathering.pizzas.find((pizza) => pizza.id === 'p01')!
    expect(p01.halfA).toBe('margherita')
    expect(p01.halfB).toBe('pepperoni')
    expect(occupiedCount(p01)).toBe(8)

    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.result?.orderedPizzaIds).toEqual(['p01'])
    const mushroomPizza = state.gathering.pizzas.find(
      (pizza) => pizza.halfA === 'mushroom' || pizza.halfB === 'mushroom',
    )!
    expect(mushroomPizza.status).toBe('CANCELLED')
    expect(mushroomPizza.cancelReason).toBe('underfilled')
    expect(mushroomPizza.halfA).toBe('mushroom')
    expect(mushroomPizza.halfB).toBeNull()
    expect(occupiedCount(mushroomPizza)).toBe(0)
    expect(state.gathering.result?.cancelledPizzaIds).toEqual([mushroomPizza.id])
    expect(money(state).orderedPizzaIds).toEqual(['p01'])

    const boardText = screenText(await renderBoard(state))
    expect(boardText).toContain('Маргарита / Пепперони')
    expect(boardText).toContain('В заказе')
    expect(boardText).toContain('8/8 · заказ отправлен')
    expect(boardText).toContain('Не набралась')
    expect(boardText).toContain('Грибная · пустая вторая половина')
    expect(countOccurrences(boardText, 'Не набралась')).toBe(1)

    const moneyText = screenText(await renderMoneyPanel(state))
    expect(moneyText).toContain('Итог заказа')
    expect(moneyText).toContain('Набрано пицц 1')
  })
})
