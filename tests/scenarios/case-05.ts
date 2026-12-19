import { describe, expect, it } from 'vitest'
import { sliceFlavorId } from '../../src/core'
import { baseState, claimSlices, closeEarly, money } from '../helpers'
import { renderBoard, renderLogPanel, renderMoneyPanel, screenText } from './screen'

describe('CASES №5: Боря, автофолбэк на достижимую цель', () => {
  it('P1 → свободный слот READY-пиццы M6; куски перенесены, лог и итог видны', async () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 3)
    state = claimSlices(state, 'vera', 'margherita', 3)
    state = claimSlices(state, 'borya', 'pepperoni', 1)
    expect(state.gathering.pizzas.map((pizza) => pizza.id)).toEqual(['p01', 'p02'])

    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.result?.fallbacks).toEqual([
      {
        personId: 'borya',
        fromFlavor: 'pepperoni',
        toFlavor: 'margherita',
        count: 1,
        targetPizzaId: 'p01',
        reason: 'moved',
        sourcePizzaIds: ['p02'],
      },
    ])
    const p01 = state.gathering.pizzas.find((pizza) => pizza.id === 'p01')!
    const p02 = state.gathering.pizzas.find((pizza) => pizza.id === 'p02')!
    expect(p01.status).toBe('ORDERED')
    expect(p02.status).toBe('CANCELLED')
    expect(p02.cancelReason).toBe('underfilled')
    const boryaSlices = p01.slices.filter((slice) => slice.ownerId === 'borya')
    expect(boryaSlices).toHaveLength(1)
    expect(boryaSlices.every((slice) => sliceFlavorId(p01, slice.index) === 'margherita')).toBe(true)
    expect(money(state).eaters).toEqual(['anya', 'borya', 'vera'])

    const boardText = screenText(await renderBoard(state))
    expect(boardText).toContain('В заказе')
    expect(boardText).toContain('7/8 · заказ отправлен')
    expect(boardText).toContain('Не набралась')
    expect(boardText).toContain('0/8 · не в заказе')

    const logText = screenText(await renderLogPanel(state))
    expect(logText).toContain('Боря: 1 кус. «Пепперони» перенесены на «Маргарита» (p01)')
    expect(logText).toContain('Пересборка при закрытии')

    const moneyText = screenText(await renderMoneyPanel(state))
    expect(moneyText).toContain('Боря')
    expect(moneyText).toContain('Маргарита · Маргарита (p01)')
  })
})
