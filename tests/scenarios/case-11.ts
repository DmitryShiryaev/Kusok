import { describe, expect, it } from 'vitest'
import { occupiedCount } from '../../src/core'
import { baseState, claimSlices, closeEarly, money } from '../helpers'
import {
  renderBoard,
  renderLogPanel,
  renderMoneyPanel,
  screenText,
} from './screen'

describe('CASES №11: меньше 3 участников / пустой сбор', () => {
  it('пустой сбор на закрытии → CLOSED_NO_ORDER, все 0 ₽, копилка не тронута', async () => {
    let state = baseState()
    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_NO_ORDER')
    expect(state.gathering.result?.message).toContain('Ни одна пицца не набрала 6 кусков')
    expect(state.gathering.pizzas).toHaveLength(0)
    const finalMoney = money(state)
    expect(finalMoney.invoiceKopecks).toBe(0)
    expect(finalMoney.deliveryTotalKopecks).toBe(0)
    expect(finalMoney.eaters).toEqual([])
    expect(Object.values(finalMoney.persons).every((person) => person.payableKopecks === 0)).toBe(
      true,
    )
    expect(state.bank.totalKopecks).toBe(0)

    const moneyText = screenText(await renderMoneyPanel(state))
    expect(moneyText).toContain('Заказ не состоялся')
    expect(moneyText).toContain('все должны 0 ₽ · доставка 0 ₽ · копилка не тронута')
    const logText = screenText(await renderLogPanel(state))
    expect(logText).toContain('Ни одна пицца не набрала 6 кусков')
  })

  it('2 едока набрали 6 кусков → NO_ORDER, «Не набралось 3 участников», все 0 ₽', async () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 3)
    state = claimSlices(state, 'borya', 'margherita', 3)
    expect(occupiedCount(state.gathering.pizzas[0]!)).toBe(6)
    state = closeEarly(state)

    expect(state.gathering.status).toBe('CLOSED_NO_ORDER')
    expect(state.gathering.result?.message).toBe(
      'Не набралось 3 участников — договаривайтесь лично',
    )
    const p01 = state.gathering.pizzas[0]!
    expect(p01.status).toBe('CANCELLED')
    expect(p01.cancelReason).toBe('no_order')
    expect(occupiedCount(p01)).toBe(0)
    expect(state.bank.totalKopecks).toBe(0)
    const finalMoney = money(state)
    expect(finalMoney.invoiceKopecks).toBe(0)
    expect(finalMoney.deliveryTotalKopecks).toBe(0)
    expect(Object.values(finalMoney.persons).every((person) => person.payableKopecks === 0)).toBe(
      true,
    )

    const boardText = screenText(await renderBoard(state))
    expect(boardText).toContain('Заказ не состоялся')
    expect(boardText).toContain('0/8 · не в заказе')
    const logText = screenText(await renderLogPanel(state))
    expect(logText).toContain('Не набралось 3 участников — договаривайтесь лично')
    const moneyText = screenText(await renderMoneyPanel(state))
    expect(moneyText).toContain('Заказ не состоялся')
    expect(moneyText).toContain('все должны 0 ₽ · доставка 0 ₽ · копилка не тронута')
  })
})
