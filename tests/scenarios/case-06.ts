import { describe, expect, it } from 'vitest'
import { formatKopecks } from '../../src/core'
import { as, baseState, claimSlices, closeEarly, money, tryReduce } from '../helpers'
import { renderBoard, renderMoneyPanel, screenText } from './screen'

describe('CASES №6: Егор ушёл после отправки', () => {
  it('долг заморожен, куски остаются в заказе, строка «вышел — долг заморожен»', async () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 2)
    state = claimSlices(state, 'borya', 'margherita', 2)
    state = claimSlices(state, 'egor', 'margherita', 2)
    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')

    const beforeMoney = money(state)
    const egorDebt = beforeMoney.persons.egor?.payableKopecks ?? 0
    expect(egorDebt).toBeGreaterThan(0)
    const bankBefore = state.bank.totalKopecks

    const result = tryReduce(as(state, 'egor'), { type: 'LEAVE' })
    expect(result.error).toBeUndefined()
    state = result.state
    expect(state.participants.find((person) => person.id === 'egor')?.status).toBe('LEFT')
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(money(state)).toEqual(beforeMoney)
    expect(state.gathering.result?.money.persons.egor?.payableKopecks).toBe(egorDebt)
    expect(state.bank.totalKopecks).toBe(bankBefore)
    const p01 = state.gathering.pizzas[0]!
    expect(p01.slices.filter((slice) => slice.ownerId === 'egor')).toHaveLength(2)
    const lastLog = state.gathering.log[state.gathering.log.length - 1]
    expect(lastLog?.kind).toBe('leave')
    expect(lastLog?.text).toContain('долг заморожен')

    const moneyText = screenText(await renderMoneyPanel(state))
    expect(moneyText).toContain('долг заморожен')
    expect(moneyText).toContain('Егор')
    expect(moneyText).toContain('вышел — долг заморожен')
    expect(moneyText).toContain(formatKopecks(egorDebt))

    const boardHtml = await renderBoard(state)
    const boardText = screenText(boardHtml)
    expect(boardText).toContain('В заказе')
    expect(boardHtml).toContain('владелец Егор')
    expect(boardHtml).toContain('в заказе, владелец Егор')
  })
})
