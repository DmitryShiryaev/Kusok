import { describe, expect, it } from 'vitest'
import { occupiedCount } from '../../src/core'
import { apply, baseState, claimSlices, closeEarly, money } from '../helpers'
import { renderBoard, renderMoneyPanel, screenText } from './screen'

const EATERS = ['anya', 'borya', 'vera'] as const

function addFlavor(state: ReturnType<typeof baseState>, flavor: string, count: number, offset: number) {
  let next = state
  for (let i = 0; i < count; i += 1) {
    next = claimSlices(next, EATERS[(offset + i) % EATERS.length]!, flavor, 1)
  }
  return next
}

describe('CASES №30: приоритет при нехватке пар', () => {
  it('3 вкуса по 4: одна пара 8 (приоритетные вкусы), третий отменён', async () => {
    let state = baseState()
    // Одинаковое время → tie-break по id: margherita < mushroom < pepperoni.
    state = addFlavor(state, 'margherita', 4, 0)
    state = addFlavor(state, 'mushroom', 4, 0)
    state = addFlavor(state, 'pepperoni', 4, 0)
    // 3 половины по 4: жадная пара 8 + одна одиночная половина 4.
    expect(state.gathering.pizzas).toHaveLength(2)

    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.result?.orderedPizzaIds).toEqual(['p01'])
    const ordered = state.gathering.pizzas[0]!
    expect(ordered.status).toBe('ORDERED')
    expect([ordered.halfA, ordered.halfB].sort()).toEqual(['margherita', 'mushroom'])
    expect(occupiedCount(ordered)).toBe(8)
    const pepperoni = state.gathering.pizzas.find((pizza) => pizza.halfA === 'pepperoni')!
    expect(pepperoni.status).toBe('CANCELLED')
    expect(pepperoni.cancelReason).toBe('underfilled')
    expect(state.gathering.result?.cancelledPizzaIds).toEqual([pepperoni.id])
    expect(money(state).orderedPizzaIds).toEqual(['p01'])

    const boardText = screenText(await renderBoard(state))
    expect(boardText).toContain('Маргарита / Грибная')
    expect(boardText).toContain('В заказе')
    expect(boardText).toContain('Не набралась')
    expect(boardText).toContain('Пепперони · пустая вторая половина')
  })

  it('4 вкуса по 4: две пары по 8, все в заказе', async () => {
    let state = baseState()
    state = addFlavor(state, 'pepperoni', 4, 0)
    state = apply(state, { type: 'SET_TIME', to: state.now + 1000 })
    state = addFlavor(state, 'margherita', 4, 0)
    state = apply(state, { type: 'SET_TIME', to: state.now + 1000 })
    state = addFlavor(state, 'mushroom', 4, 0)
    state = apply(state, { type: 'SET_TIME', to: state.now + 1000 })
    state = addFlavor(state, 'bbq_chicken', 4, 0)

    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.result?.orderedPizzaIds).toEqual(['p01', 'p02'])
    expect(state.gathering.pizzas).toHaveLength(2)
    expect(state.gathering.pizzas.every((pizza) => pizza.status === 'ORDERED')).toBe(true)
    expect(state.gathering.pizzas.every((pizza) => occupiedCount(pizza) === 8)).toBe(true)
    expect(state.gathering.result?.cancelledPizzaIds).toEqual([])
    expect(money(state).orderedPizzaIds).toHaveLength(2)

    const boardText = screenText(await renderBoard(state))
    expect(boardText).toContain('В заказе')
    expect(boardText).toContain('8/8 · заказ отправлен')
    expect(boardText).not.toContain('Не набралась')
    const moneyText = screenText(await renderMoneyPanel(state))
    expect(moneyText).toContain('Набрано пицц 2')
  })
})
