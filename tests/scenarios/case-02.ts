import { describe, expect, it } from 'vitest'
import { occupiedCount, sliceState } from '../../src/core'
import { baseState, claimSlices, closeEarly, money } from '../helpers'
import {
  countOccurrences,
  renderBoard,
  renderMoneyPanel,
  screenText,
} from './screen'

describe('CASES №2: 6/8, два ничьих куска', () => {
  it('итог делится между занятыми кусками: 690/6 = 115 ₽, два COMMON', async () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 2)
    state = claimSlices(state, 'borya', 'margherita', 2)
    state = claimSlices(state, 'vera', 'margherita', 2)
    expect(state.gathering.pizzas).toHaveLength(1)
    const openText = screenText(await renderBoard(state))
    expect(openText).toContain('6/8 · набрана')
    expect(openText).toContain('Набрана')

    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    const p01 = state.gathering.pizzas[0]!
    expect(p01.status).toBe('ORDERED')
    expect(occupiedCount(p01)).toBe(6)
    const common = p01.slices.filter((slice) => sliceState(p01, slice.index) === 'COMMON')
    expect(common).toHaveLength(2)
    expect(common.every((slice) => slice.ownerId === null && !slice.claimId)).toBe(true)

    const finalMoney = money(state)
    expect(finalMoney.pizzas.p01?.sliceCharges).toHaveLength(6)
    expect(finalMoney.pizzas.p01?.sliceCharges.every((charge) => charge.chargedKopecks === 11500)).toBe(
      true,
    )
    expect(finalMoney.pizzas.p01?.discountedKopecks).toBe(69000)
    expect(finalMoney.persons.anya?.pizzaKopecks).toBe(23000)
    expect(finalMoney.persons.borya?.pizzaKopecks).toBe(23000)
    expect(finalMoney.persons.vera?.pizzaKopecks).toBe(23000)

    const boardHtml = await renderBoard(state)
    const boardText = screenText(boardHtml)
    expect(boardText).toContain('В заказе')
    expect(boardText).toContain('6/8 · заказ отправлен')
    expect(boardText).toContain('кусок: 115 ₽')
    expect(boardText).toContain('общий')
    // aria-label общего куска (видимый текст кнопки — «общий»).
    expect(boardHtml).toContain('общий, оплачен вскладчину')
    expect(countOccurrences(boardHtml, 'slice-seat--common')).toBe(2)
    expect(countOccurrences(boardHtml, 'slice-seat--free')).toBe(0)
    expect(countOccurrences(boardHtml, 'slice-seat__plus')).toBe(0)

    const moneyText = screenText(await renderMoneyPanel(state))
    expect(moneyText).toContain('690,00 ₽')
    expect(moneyText).toContain('Итог заказа')
  })
})
