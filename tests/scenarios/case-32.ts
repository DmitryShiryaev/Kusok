import { describe, expect, it } from 'vitest'
import { baseState, claimSlices, closeEarly, money } from '../helpers'
import {
  countOccurrences,
  renderBoard,
  renderLogPanel,
  renderMoneyPanel,
  screenText,
} from './screen'

describe('CASES №32: 2+2+2 → обоснованный NO_ORDER', () => {
  it('ни одна пара половин не даёт ≥6; все пиццы отменены, все 0 ₽', async () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 2)
    state = claimSlices(state, 'borya', 'pepperoni', 2)
    state = claimSlices(state, 'vera', 'mushroom', 2)
    expect(state.gathering.pizzas).toHaveLength(3)
    expect(state.gathering.pizzas.every((pizza) => pizza.halfB === null)).toBe(true)

    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_NO_ORDER')
    expect(state.gathering.result?.message).toContain('Ни одна пицца не набрала 6 кусков')
    expect(state.gathering.pizzas.every((pizza) => pizza.status === 'CANCELLED')).toBe(true)
    expect(
      state.gathering.pizzas.every((pizza) => pizza.cancelReason === 'underfilled'),
    ).toBe(true)
    expect(state.gathering.result?.orderedPizzaIds).toEqual([])
    const finalMoney = money(state)
    expect(finalMoney.deliveryTotalKopecks).toBe(0)
    expect(finalMoney.invoiceKopecks).toBe(0)
    expect(Object.values(finalMoney.persons).every((person) => person.payableKopecks === 0)).toBe(
      true,
    )
    expect(state.bank.totalKopecks).toBe(0)

    const boardText = screenText(await renderBoard(state))
    expect(countOccurrences(boardText, 'Не набралась')).toBe(3)
    expect(boardText).not.toContain('В заказе')
    expect(boardText).toContain('0/8 · не в заказе')

    const moneyText = screenText(await renderMoneyPanel(state))
    expect(moneyText).toContain('Заказ не состоялся')
    expect(moneyText).toContain('все должны 0 ₽ · доставка 0 ₽ · копилка не тронута')
    const logText = screenText(await renderLogPanel(state))
    expect(logText).toContain('Ни одна пицца не набрала 6 кусков — заказ не состоялся')
  })
})
