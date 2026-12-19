import { describe, expect, it } from 'vitest'
import { occupiedCount } from '../../src/core'
import { baseState, claimSlices, closeEarly, money } from '../helpers'
import {
  countOccurrences,
  renderBoard,
  renderLogPanel,
  renderMoneyPanel,
  screenText,
} from './screen'

const EATERS = ['anya', 'borya', 'vera'] as const

function addFlavor(state: ReturnType<typeof baseState>, flavor: string, count: number) {
  let next = state
  for (let i = 0; i < count; i += 1) {
    next = claimSlices(next, EATERS[i % EATERS.length]!, flavor, 1)
  }
  return next
}

describe('CASES №34: гавайская в канонической упаковке', () => {
  it('H9 → 8/8 в заказе + 1/8 отменена', async () => {
    let state = addFlavor(baseState(), 'hawaiian', 9)
    expect(state.gathering.pizzas).toHaveLength(2)

    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.result?.orderedPizzaIds).toEqual(['p01'])
    const p01 = state.gathering.pizzas[0]!
    const p02 = state.gathering.pizzas[1]!
    expect(p01.status).toBe('ORDERED')
    expect(occupiedCount(p01)).toBe(8)
    expect(p01.halfA).toBe('hawaiian')
    expect(p01.halfB).toBe('hawaiian')
    expect(p02.status).toBe('CANCELLED')
    expect(p02.cancelReason).toBe('underfilled')
    expect(occupiedCount(p02)).toBe(0)
    expect(money(state).orderedPizzaIds).toEqual(['p01'])

    const boardText = screenText(await renderBoard(state))
    expect(boardText).toContain('Гавайская')
    expect(boardText).not.toContain('Гавайская /')
    expect(boardText).toContain('8/8 · заказ отправлен')
    expect(boardText).toContain('Не набралась')
    expect(boardText).toContain('0/8 · не в заказе')
    expect(countOccurrences(boardText, 'Не набралась')).toBe(1)
  })

  it('H14 → 8/8 + 6/8 обе в заказе', async () => {
    let state = addFlavor(baseState(), 'hawaiian', 14)
    expect(state.gathering.pizzas).toHaveLength(2)

    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.result?.orderedPizzaIds).toEqual(['p01', 'p02'])
    expect(state.gathering.result?.cancelledPizzaIds).toEqual([])
    expect(occupiedCount(state.gathering.pizzas[0]!)).toBe(8)
    expect(occupiedCount(state.gathering.pizzas[1]!)).toBe(6)
    expect(state.gathering.pizzas.every((pizza) => pizza.status === 'ORDERED')).toBe(true)
    expect(state.gathering.pizzas.every((pizza) => pizza.halfA === 'hawaiian' && pizza.halfB === 'hawaiian')).toBe(
      true,
    )
    expect(money(state).orderedPizzaIds).toHaveLength(2)

    const boardText = screenText(await renderBoard(state))
    expect(countOccurrences(boardText, 'В заказе')).toBe(2)
    expect(boardText).toContain('8/8 · заказ отправлен')
    expect(boardText).toContain('6/8 · заказ отправлен')
    expect(boardText).not.toContain('Не набралась')
  })

  it('H4+M4 не смешиваются: обе недобранные → NO_ORDER', async () => {
    let state = baseState()
    state = claimSlices(state, 'zhenya', 'hawaiian', 4)
    state = claimSlices(state, 'vera', 'margherita', 4)
    expect(state.gathering.pizzas).toHaveLength(2)
    for (const pizza of state.gathering.pizzas) {
      const halves = [pizza.halfA, pizza.halfB]
      expect(halves.includes('hawaiian') && halves.includes('margherita')).toBe(false)
      if (halves.includes('hawaiian')) {
        expect(pizza.halfA).toBe('hawaiian')
        expect(pizza.halfB).toBe('hawaiian')
      }
    }

    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_NO_ORDER')
    expect(
      state.gathering.pizzas.every(
        (pizza) => pizza.status === 'CANCELLED' && pizza.cancelReason === 'underfilled',
      ),
    ).toBe(true)
    expect(state.gathering.result?.message).toContain('Ни одна пицца не набрала 6 кусков')
    expect(money(state).deliveryTotalKopecks).toBe(0)

    const boardText = screenText(await renderBoard(state))
    expect(countOccurrences(boardText, 'Не набралась')).toBe(2)
    expect(boardText).not.toContain('Гавайская / Маргарита')
    const moneyText = screenText(await renderMoneyPanel(state))
    expect(moneyText).toContain('Заказ не состоялся')
    const logText = screenText(await renderLogPanel(state))
    expect(logText).toContain('Ни одна пицца не набрала 6 кусков')
  })
})
