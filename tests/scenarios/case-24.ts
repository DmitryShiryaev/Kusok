import { describe, expect, it } from 'vitest'
import { discountKopecks } from '../../src/core'
import { baseState, claimSlices, money } from '../helpers'
import { renderMoneyPanel, screenText } from './screen'

describe('CASES №24: округление скидки', () => {
  it('half-up до копейки, LR по пиццам, скидка строкой в детализации', async () => {
    expect(discountKopecks(12345, 10)).toBe(1235)
    expect(discountKopecks(12344, 10)).toBe(1234)
    expect(discountKopecks(69000, 5)).toBe(3450)
    expect(discountKopecks(69000, 0)).toBe(0)

    let state = baseState()
    const eaters = ['anya', 'borya', 'vera']
    const flavors = ['margherita', 'pepperoni', 'mushroom']
    for (const flavor of flavors) {
      for (let i = 0; i < 8; i += 1) {
        state = claimSlices(state, eaters[i % eaters.length]!, flavor, 1)
      }
    }
    expect(state.gathering.pizzas).toHaveLength(3)
    const live = money(state)
    expect(live.subtotalKopecks).toBe(223000)
    expect(live.discountPercent).toBe(5)
    expect(live.discountKopecks).toBe(11150)
    expect(live.pizzasAfterDiscountKopecks).toBe(211850)
    expect(live.invoiceKopecks).toBe(211850 + 29000)
    const allocated = Object.values(live.pizzas).reduce(
      (sum, pizza) => sum + pizza.discountedKopecks,
      0,
    )
    expect(allocated).toBe(live.pizzasAfterDiscountKopecks)
    for (const info of Object.values(live.pizzas)) {
      const charged = info.sliceCharges.reduce((sum, charge) => sum + charge.chargedKopecks, 0)
      expect(charged).toBe(info.discountedKopecks)
    }

    const moneyText = screenText(await renderMoneyPanel(state))
    expect(moneyText).toContain('Пиццы 2 230,00 ₽')
    expect(moneyText).toContain('Скидка 5%')
    expect(moneyText).toContain('−111,50 ₽')
    expect(moneyText).toContain('Счёт 2 408,50 ₽')
  })
})
