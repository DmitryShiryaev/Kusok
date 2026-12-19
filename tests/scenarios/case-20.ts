import { describe, expect, it } from 'vitest'
import { apply, as, baseState, claimSlices, closeEarly, money, tryReduce } from '../helpers'
import {
  buttonIsDisabled,
  renderActorControls,
  renderFlavorPicker,
  screenText,
} from './screen'

describe('CASES №20: возврат участника', () => {
  it('до close старые куски/фолбэк не возвращаются; после close возврат read-only', async () => {
    let state = baseState()
    state = claimSlices(state, 'borya', 'pepperoni', 3)
    expect(state.participants.find((person) => person.id === 'borya')?.fallback).not.toBeNull()

    state = apply(as(state, 'borya'), { type: 'LEAVE' })
    expect(state.participants.find((person) => person.id === 'borya')?.status).toBe('LEFT')
    expect(state.participants.find((person) => person.id === 'borya')?.fallback).toBeNull()
    expect(state.gathering.claims).toHaveLength(0)
    expect(state.gathering.pizzas).toHaveLength(0)

    const leftControls = screenText(await renderActorControls(state))
    expect(leftControls).toContain('вышел из сбора')
    expect(leftControls).toContain('Вернуться в сбор')
    expect(leftControls).toContain('Возврат не восстановит прежние куски и фолбэк.')
    const leftPicker = await renderFlavorPicker(state)
    const leftPickerText = screenText(leftPicker)
    expect(leftPickerText).toContain('Вы вышли из сбора — сначала вернитесь, чтобы брать куски.')
    expect(buttonIsDisabled(leftPicker, 'Пепперони')).toBe(true)

    state = apply(as(state, 'borya'), { type: 'REJOIN' })
    expect(state.participants.find((person) => person.id === 'borya')?.status).toBe('ACTIVE')
    expect(state.participants.find((person) => person.id === 'borya')?.fallback).toBeNull()
    expect(state.gathering.claims).toHaveLength(0)
    expect(state.gathering.pizzas).toHaveLength(0)
    const returnedControls = screenText(await renderActorControls(state))
    expect(returnedControls).toContain('Автофолбэк не задан.')
    expect(returnedControls).not.toContain('Вы вышли из сбора — брать куски нельзя.')
    const returnedPicker = await renderFlavorPicker(state)
    expect(screenText(returnedPicker)).not.toContain('Вы вышли из сбора — сначала вернитесь')
    expect(buttonIsDisabled(returnedPicker, 'Пепперони')).toBe(false)

    // Заказ и возврат после закрытия — только просмотр, долг заморожен.
    state = claimSlices(state, 'anya', 'margherita', 2)
    state = claimSlices(state, 'borya', 'margherita', 2)
    state = claimSlices(state, 'vera', 'margherita', 2)
    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    const frozenMoney = money(state)
    state = apply(as(state, 'borya'), { type: 'LEAVE' })
    const afterLeaveMoney = money(state)
    expect(afterLeaveMoney).toEqual(frozenMoney)
    state = apply(as(state, 'borya'), { type: 'REJOIN' })
    expect(state.participants.find((person) => person.id === 'borya')?.status).toBe('ACTIVE')
    expect(money(state)).toEqual(frozenMoney)
    const attempt = tryReduce(state, { type: 'CLAIM_FLAVOR_SLICE', flavor: 'margherita' })
    expect(attempt.error).toBe('Сбор уже закрыт')
    const closedControls = screenText(await renderActorControls(state))
    expect(closedControls).toContain('Сбор закрыт: куски и суммы заморожены, изменения недоступны.')
    const closedPicker = screenText(await renderFlavorPicker(state))
    expect(closedPicker).toContain('Сбор закрыт — новые куски не добавить.')
  })
})
