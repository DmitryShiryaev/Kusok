import { describe, expect, it } from 'vitest'
import { allocateLargestRemainder, ceilToRubleKopecks } from '../../src/core'
import { baseState, claimSlices, closeEarly, money } from '../helpers'
import { renderMoneyPanel, screenText } from './screen'

describe('CASES №9: 1000 ₽ на троих и округление до рубля', () => {
  it('LR 333.34+333.33+333.33, ceil 334×3, взносы в копилку; строки в детализации', async () => {
    const exact = allocateLargestRemainder(100000, [
      { id: 'anya', weight: 1 },
      { id: 'borya', weight: 1 },
      { id: 'vera', weight: 1 },
    ])
    expect(exact).toEqual({ anya: 33334, borya: 33333, vera: 33333 })
    const payable = {
      anya: ceilToRubleKopecks(exact.anya ?? 0),
      borya: ceilToRubleKopecks(exact.borya ?? 0),
      vera: ceilToRubleKopecks(exact.vera ?? 0),
    }
    expect(payable).toEqual({ anya: 33400, borya: 33400, vera: 33400 })
    expect(Object.values(payable).reduce((sum, value) => sum + value, 0)).toBe(100200)
    const contributions = {
      anya: payable.anya - (exact.anya ?? 0),
      borya: payable.borya - (exact.borya ?? 0),
      vera: payable.vera - (exact.vera ?? 0),
    }
    expect(contributions).toEqual({ anya: 66, borya: 67, vera: 67 })
    expect(contributions.anya + contributions.borya + contributions.vera).toBe(200)

    // Реальный сбор: 6/8 Margherita на троих, ceil и взносы в копилку.
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 2)
    state = claimSlices(state, 'borya', 'margherita', 2)
    state = claimSlices(state, 'vera', 'margherita', 2)
    state = closeEarly(state)
    const finalMoney = money(state)
    expect(finalMoney.invoiceKopecks).toBe(98000)
    expect(finalMoney.persons.anya).toMatchObject({
      exactKopecks: 32667,
      payableKopecks: 32700,
      contributionKopecks: 33,
    })
    expect(finalMoney.persons.borya).toMatchObject({
      exactKopecks: 32667,
      payableKopecks: 32700,
      contributionKopecks: 33,
    })
    expect(finalMoney.persons.vera).toMatchObject({
      exactKopecks: 32666,
      payableKopecks: 32700,
      contributionKopecks: 34,
    })
    expect(finalMoney.bankContributionKopecks).toBe(100)
    expect(state.bank.totalKopecks).toBe(100)

    const moneyText = screenText(await renderMoneyPanel(state))
    expect(moneyText).toContain('981,00 ₽')
    expect(moneyText).toContain('980,00 ₽')
    expect(moneyText).toContain('1,00 ₽')
    expect(moneyText).toContain('326,67 ₽')
    expect(moneyText).toContain('326,66 ₽')
    expect(moneyText).toContain('327,00 ₽')
    expect(moneyText).toContain('+0,33 ₽')
    expect(moneyText).toContain('+0,34 ₽')
    expect(moneyText).toContain('вверх до целого рубля')
    expect(moneyText).toContain('В копилку офиса с этой суммы')
  })
})
