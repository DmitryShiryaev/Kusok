import { describe, expect, it } from 'vitest'
import { occupiedCount } from '../../src/core'
import { apply, as, baseState, claimSlices, tryReduce } from '../helpers'
import {
  buttonIsDisabled,
  renderBoard,
  renderFlavorPicker,
  screenText,
} from './screen'

describe('CASES №12: Зоя за минуту и момент дедлайна', () => {
  it('за минуту до дедлайна взять можно; в момент дедлайна CLOSE-then-action и отказ', async () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'hawaiian', 2)
    state = claimSlices(state, 'borya', 'hawaiian', 2)
    state = claimSlices(state, 'vera', 'hawaiian', 1)
    expect(occupiedCount(state.gathering.pizzas[0]!)).toBe(5)

    // Зоя за минуту до дедлайна — сбор ещё OPEN, кусок берётся.
    state = apply(state, { type: 'SET_TIME', to: state.gathering.deadline - 60000 })
    state = claimSlices(state, 'zoya', 'hawaiian', 1)
    expect(state.gathering.status).toBe('OPEN')
    expect(state.gathering.claims).toHaveLength(6)
    expect(occupiedCount(state.gathering.pizzas[0]!)).toBe(6)

    const openBoardText = screenText(await renderBoard(state))
    expect(openBoardText).toContain('6/8 · набрана')
    expect(openBoardText).toContain('осталось 1 мин')
    const openPicker = await renderFlavorPicker(state)
    const openPickerText = screenText(openPicker)
    expect(openPickerText).toContain('уйдёт в пиццу #')
    expect(openPickerText).toContain('моих кусков: 1')
    expect(buttonIsDisabled(openPicker, 'Гавайская')).toBe(false)

    // Момент дедлайна: ленивое закрытие перед действием, клик отклонён.
    const tampered = structuredClone(state)
    tampered.now = tampered.gathering.deadline
    const attempt = tryReduce(tampered, { type: 'CLAIM_FLAVOR_SLICE', flavor: 'hawaiian' })
    expect(attempt.error).toBe('Сбор уже закрыт')
    expect(attempt.state.gathering.status).toBe('CLOSED_ORDER')
    expect(attempt.state.gathering.closeReason).toBe('deadline')
    expect(attempt.state.gathering.claims).toHaveLength(6)
    expect(attempt.state.gathering.pizzas[0]?.status).toBe('ORDERED')

    const closed = attempt.state
    const closedBoardHtml = await renderBoard(closed)
    const closedBoardText = screenText(closedBoardHtml)
    expect(closedBoardText).toContain('В заказе')
    expect(closedBoardText).toContain('6/8 · заказ отправлен')

    const closedPicker = await renderFlavorPicker(closed)
    const closedPickerText = screenText(closedPicker)
    expect(closedPickerText).toContain('Сбор закрыт — новые куски не добавить.')
    expect(closedPickerText).toContain('выбор недоступен')
    expect(closedPickerText).not.toContain('уйдёт в пиццу #')
    expect(buttonIsDisabled(closedPicker, 'Гавайская')).toBe(true)

    // После закрытия — read-only: заход и клик отклоняются.
    const after = tryReduce(as(closed, 'dasha'), { type: 'CLAIM_FLAVOR_SLICE', flavor: 'hawaiian' })
    expect(after.error).toBe('Сбор уже закрыт')
  })
})
