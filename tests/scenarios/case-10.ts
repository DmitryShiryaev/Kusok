import { describe, expect, it } from 'vitest'
import { baseState, claimSlices, closeEarly, money } from '../helpers'
import { renderMoneyPanel, screenText } from './screen'

describe('CASES №10: доставка 290 ₽ поровну между едоками', () => {
  it('96.67 + 96.67 + 96.66 по id; у кого 0 кусков — 0 ₽', async () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 2)
    state = claimSlices(state, 'borya', 'margherita', 2)
    state = claimSlices(state, 'vera', 'margherita', 2)
    state = closeEarly(state)

    const finalMoney = money(state)
    expect(finalMoney.deliveryTotalKopecks).toBe(29000)
    expect(finalMoney.eaters).toEqual(['anya', 'borya', 'vera'])
    expect(finalMoney.deliveryByPerson.anya).toBe(9667)
    expect(finalMoney.deliveryByPerson.borya).toBe(9667)
    expect(finalMoney.deliveryByPerson.vera).toBe(9666)
    expect(finalMoney.deliveryByPerson.dasha).toBe(0)
    expect(finalMoney.persons.dasha).toMatchObject({
      pizzaKopecks: 0,
      deliveryKopecks: 0,
      exactKopecks: 0,
      payableKopecks: 0,
      isEater: false,
    })

    const moneyText = screenText(await renderMoneyPanel(state))
    expect(moneyText).toContain('на 3 едоков поровну')
    expect(moneyText).toContain('Доставка (поровну на 3 едоков)')
    expect(moneyText).toContain('96,67 ₽')
    expect(moneyText).toContain('96,66 ₽')
    expect(moneyText).toContain('Кусков в заказе нет — 0 ₽.')
    expect(moneyText).toContain('Даша')
  })
})
