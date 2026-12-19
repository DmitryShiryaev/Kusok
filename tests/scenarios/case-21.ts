import { describe, expect, it } from 'vitest'
import { apply, as, baseState, claimSlices, closeEarly, money, tryReduce } from '../helpers'
import {
  renderHostPanel,
  renderMoneyPanel,
  screenText,
} from './screen'

describe('CASES №21: полномочия хоста', () => {
  it('хост не спонсор; дедлайн/отмена/ростер/новый сбор; ручных пицц и вкусов нет', async () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 1)
    const p01 = state.gathering.pizzas[0]!.id
    const nonHost = as(state, 'borya')
    for (const event of [
      { type: 'CANCEL_PIZZA', pizzaId: p01 },
      { type: 'EXTEND_DEADLINE', deadline: state.gathering.deadline + 60000 },
      { type: 'CLOSE_EARLY' },
      { type: 'ADD_PARTICIPANT', name: 'Нельзя' },
    ] as const) {
      const rejected = tryReduce(nonHost, event)
      expect(rejected.error).toContain('только хосту')
    }
    const hostHint = screenText(await renderHostPanel(nonHost))
    expect(hostHint).toContain('Панель хоста доступна только Ане')

    // Хост: добавить участника, продлить вперёд, отменить пиццу.
    state = as(state, state.hostId)
    state = apply(state, { type: 'ADD_PARTICIPANT', name: 'Саша' })
    expect(state.participants).toHaveLength(13)
    expect(state.participants[12]).toMatchObject({ id: 'custom-01', name: 'Саша', status: 'ACTIVE' })
    const oldDeadline = state.gathering.deadline
    state = apply(state, { type: 'EXTEND_DEADLINE', deadline: oldDeadline + 15 * 60000 })
    expect(state.gathering.deadline).toBe(oldDeadline + 15 * 60000)
    const backward = tryReduce(state, { type: 'EXTEND_DEADLINE', deadline: oldDeadline })
    expect(backward.error).toContain('только продлить')
    state = apply(state, { type: 'CANCEL_PIZZA', pizzaId: p01 })
    expect(state.gathering.pizzas).toHaveLength(0)

    // Ручного добавления пицц/правки вкусов нет.
    for (const event of [
      { type: 'SET_PIZZA_FLAVORS', pizzaId: 'p01', halfA: 'margherita', halfB: 'margherita' },
      { type: 'ADD_PIZZA', flavor: 'margherita' },
      { type: 'REMOVE_PIZZA', pizzaId: 'p01' },
    ] as const) {
      expect(tryReduce(state, event as never).error).toBe('Неизвестное событие')
    }

    // Хост платит наравне со всеми: 6/8 на троих, без спонсорства чужих кусков.
    state = claimSlices(state, 'anya', 'margherita', 2)
    state = claimSlices(state, 'borya', 'margherita', 2)
    state = claimSlices(state, 'vera', 'margherita', 2)
    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    const finalMoney = money(state)
    expect(finalMoney.persons.anya?.exactKopecks).toBe(finalMoney.persons.borya?.exactKopecks)
    expect(finalMoney.persons.anya?.payableKopecks).toBe(32700)
    expect(finalMoney.persons.anya?.contributionKopecks).toBe(33)
    expect(finalMoney.sumPayableKopecks).toBe(
      finalMoney.invoiceKopecks + finalMoney.bankContributionKopecks,
    )

    const hostPanelText = screenText(await renderHostPanel(state))
    expect(hostPanelText).toContain('Аня — организатор, не спонсор')
    expect(hostPanelText).toContain('Скопировать сводку в чат')
    expect(hostPanelText).toContain('Создать новый сбор')
    expect(hostPanelText).toContain('Дедлайн нового сбора')
    expect(hostPanelText).toContain('Скопировать ссылку на сбор')

    const nonHostClosed = tryReduce(as(state, 'borya'), {
      type: 'CREATE_GATHERING',
      deadline: state.now + 60000,
    })
    expect(nonHostClosed.error).toContain('только хосту')

    const bankBefore = state.bank.totalKopecks
    const next = tryReduce(state, {
      type: 'CREATE_GATHERING',
      deadline: state.now + 60 * 60000,
    })
    expect(next.error).toBeUndefined()
    expect(next.state.gathering.id).toBe('g-01')
    expect(next.state.gathering.status).toBe('OPEN')
    expect(next.state.gathering.pizzas).toEqual([])
    expect(next.state.participants.every((person) => person.status === 'ACTIVE')).toBe(true)
    expect(next.state.participants.every((person) => person.fallback === null)).toBe(true)
    expect(next.state.bank.totalKopecks).toBe(bankBefore)
    const openHostText = screenText(await renderHostPanel(next.state))
    expect(openHostText).not.toContain('Создать новый сбор')
    expect(openHostText).toContain('13/30')

    const moneyText = screenText(await renderMoneyPanel(state))
    expect(moneyText).toContain('Итог заказа')
    expect(moneyText).toContain('долг заморожен')
  })
})
