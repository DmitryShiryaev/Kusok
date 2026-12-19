import { describe, expect, it } from 'vitest'
import { baseState, claimSlices, closeEarly, money } from '../helpers'
import { renderBoard, renderMoneyPanel, screenText } from './screen'

describe('CASES №3: половины «Четыре сыра» + «Маргарита»', () => {
  it('каноническая пара 4+4: половина 50%, итог пиццы 790 ₽, две подписи', async () => {
    let state = baseState()
    for (const actor of ['anya', 'borya', 'vera', 'dasha']) {
      state = claimSlices(state, actor, 'four_cheese', 1)
      state = claimSlices(state, actor, 'margherita', 1)
    }
    expect(state.gathering.pizzas).toHaveLength(1)
    const p01 = state.gathering.pizzas[0]!
    expect(p01.halfA).toBe('four_cheese')
    expect(p01.halfB).toBe('margherita')

    const live = money(state)
    expect(live.subtotalKopecks).toBe(79000)
    expect(live.pizzas.p01?.totalKopecks).toBe(79000)
    expect(live.pizzas.p01?.baseSliceKopecks.four_cheese).toBe(11125)
    expect(live.pizzas.p01?.baseSliceKopecks.margherita).toBe(8625)

    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    const finalMoney = money(state)
    expect(finalMoney.subtotalKopecks).toBe(79000)
    expect(finalMoney.pizzas.p01?.totalKopecks).toBe(79000)
    expect(
      finalMoney.pizzas.p01?.sliceCharges.reduce((sum, charge) => sum + charge.chargedKopecks, 0),
    ).toBe(79000)
    expect(finalMoney.persons.anya?.slices).toHaveLength(2)

    const boardText = screenText(await renderBoard(state))
    expect(boardText).toContain('#1')
    expect(boardText).toContain('Четыре сыра / Маргарита')
    expect(boardText).toContain('Левая: Четыре сыра')
    expect(boardText).toContain('Правая: Маргарита')
    expect(boardText).toContain('пицца целиком: 790 ₽')
    expect(boardText).toContain('Четыре сыра — кусок: 111,25 ₽')
    expect(boardText).toContain('Маргарита — кусок: 86,25 ₽')
    expect(boardText).toContain('В заказе')
    expect(boardText).toContain('8/8 · заказ отправлен')

    const moneyText = screenText(await renderMoneyPanel(state))
    expect(moneyText).toContain('790,00 ₽')
    expect(moneyText).toContain('Доставка')
    expect(moneyText).toContain('290,00 ₽')
  })
})
