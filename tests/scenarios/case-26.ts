import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { as, baseState, claimSlices, closeEarly, money, tryReduce } from '../helpers'
import { renderHostPanel, renderMoneyPanel, screenText } from './screen'

describe('CASES №26: новый сбор после закрытия и ссылка', () => {
  it('g-01…: ростер ACTIVE, фолбэки очищены, пиццы с нуля, копилка сохраняется; ссылка ?g=id', async () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 2)
    state = claimSlices(state, 'borya', 'margherita', 2)
    state = claimSlices(state, 'vera', 'margherita', 2)
    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    const bankBefore = state.bank.totalKopecks
    expect(bankBefore).toBe(100)

    const hostClosedText = screenText(await renderHostPanel(as(state, state.hostId)))
    expect(hostClosedText).toContain('Дедлайн нового сбора')
    expect(hostClosedText).toContain('Создать новый сбор')
    expect(hostClosedText).toContain('Скопировать ссылку на сбор')
    expect(hostClosedText).toContain('Скопировать сводку в чат')

    const nonHost = tryReduce(as(state, 'borya'), {
      type: 'CREATE_GATHERING',
      deadline: state.now + 60 * 60000,
    })
    expect(nonHost.error).toContain('только хосту')
    const past = tryReduce(state, { type: 'CREATE_GATHERING', deadline: state.now })
    expect(past.error).toContain('в будущем')

    const deadline = state.now + 30 * 60000
    const created = tryReduce(state, { type: 'CREATE_GATHERING', deadline })
    expect(created.error).toBeUndefined()
    state = created.state
    expect(state.gathering.id).toBe('g-01')
    expect(state.gathering.status).toBe('OPEN')
    expect(state.gathering.createdAt).toBe(state.now)
    expect(state.gathering.deadline).toBe(deadline)
    expect(state.gathering.closedAt).toBeNull()
    expect(state.gathering.result).toBeNull()
    expect(state.gathering.claims).toEqual([])
    expect(state.gathering.pizzas).toEqual([])
    expect(state.gathering.firstClaimAt).toEqual({})
    expect(state.gathering.nextClaimSeq).toBe(1)
    expect(state.gathering.log).toHaveLength(1)
    expect(state.gathering.log[0]?.text).toContain('Хост создал новый сбор g-01')
    expect(state.participants.every((person) => person.status === 'ACTIVE')).toBe(true)
    expect(state.participants.every((person) => person.fallback === null)).toBe(true)
    expect(state.actorId).toBe(state.hostId)
    expect(state.bank.totalKopecks).toBe(bankBefore)
    expect(state.bank.contributions).toHaveLength(1)
    expect(money(state).invoiceKopecks).toBe(0)

    const again = tryReduce(state, {
      type: 'CREATE_GATHERING',
      deadline: deadline + 60000,
    })
    expect(again.error).toContain('Сбор уже идёт')

    const openHostText = screenText(await renderHostPanel(state))
    expect(openHostText).not.toContain('Создать новый сбор')
    expect(openHostText).toContain('12/30')

    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_NO_ORDER')
    const second = tryReduce(state, {
      type: 'CREATE_GATHERING',
      deadline: state.now + 60 * 60000,
    })
    expect(second.error).toBeUndefined()
    expect(second.state.gathering.id).toBe('g-02')
    expect(second.state.bank.totalKopecks).toBe(bankBefore)
    expect(second.state.nextGatheringSeq).toBe(3)

    // Ссылка на сбор: URL прототипа с ?g=<id> (контракт D20, App.vue copyLink).
    const appSource = readFileSync(
      fileURLToPath(new URL('../../src/App.vue', import.meta.url)),
      'utf8',
    )
    expect(appSource).toContain("url.searchParams.set('g', current.gathering.id)")
    const url = new URL('http://127.0.0.1:4173/')
    url.searchParams.set('g', second.state.gathering.id)
    expect(url.toString()).toContain('?g=g-02')

    const moneyText = screenText(await renderMoneyPanel(second.state))
    expect(moneyText).toContain('Предварительный итог')
  })
})
