import { describe, expect, it } from 'vitest'
import { apply, as, baseState, tryReduce } from '../helpers'
import {
  buttonIsDisabled,
  renderActorControls,
  renderHostPanel,
  screenText,
} from './screen'

describe('CASES №25: ростер до 30', () => {
  it('12 из people.json + ручное добавление до 30, unique id, имя 1–40, переключатель', async () => {
    let state = baseState()
    expect(state.participants).toHaveLength(12)
    expect(state.participants[0]?.id).toBe('anya')

    const initialHostText = screenText(await renderHostPanel(state))
    expect(initialHostText).toContain('12/30')
    expect(initialHostText).toContain('Имя нового участника')
    expect(initialHostText).toContain('Добавить')

    state = as(state, state.hostId)
    expect(tryReduce(state, { type: 'ADD_PARTICIPANT', name: '   ' }).error).toBe(
      'Введите имя участника',
    )
    expect(tryReduce(state, { type: 'ADD_PARTICIPANT', name: 'x'.repeat(41) }).error).toContain(
      'слишком длинное',
    )
    expect(tryReduce(state, { type: 'ADD_PARTICIPANT', name: ' аня ' }).error).toContain(
      'уже есть',
    )

    // Имя ровно 40 символов допустимо.
    const forty = 'Б'.repeat(40)
    state = apply(state, { type: 'ADD_PARTICIPANT', name: forty })
    expect(state.participants).toHaveLength(13)
    expect(state.participants[12]?.name).toBe(forty)

    for (let i = 2; i <= 18; i += 1) {
      state = apply(state, { type: 'ADD_PARTICIPANT', name: `Новичок ${i}` })
    }
    expect(state.participants).toHaveLength(30)
    expect(state.participants[12]?.id).toBe('custom-01')
    expect(state.participants[29]?.id).toBe('custom-18')
    expect(state.participants[29]?.status).toBe('ACTIVE')
    const ids = state.participants.map((person) => person.id)
    expect(new Set(ids).size).toBe(30)

    const over = tryReduce(state, { type: 'ADD_PARTICIPANT', name: 'Тридцать первый' })
    expect(over.error).toContain('лимит')
    expect(over.state.participants).toHaveLength(30)

    const fullHostHtml = await renderHostPanel(state)
    const fullHostText = screenText(fullHostHtml)
    expect(fullHostText).toContain('30/30')
    expect(fullHostText).toContain('Лимит ростера 30 участников достигнут.')
    expect(buttonIsDisabled(fullHostHtml, 'Добавить')).toBe(true)
    expect(/<input\b[^>]*\sdisabled(?:\s|=|>)/.test(fullHostHtml)).toBe(true)

    const switched = apply(state, { type: 'SET_ACTOR', actorId: 'custom-01' })
    expect(switched.actorId).toBe('custom-01')
    const controlsHtml = await renderActorControls(state)
    const controlsText = screenText(controlsHtml)
    expect(controlsHtml).toContain('value="custom-01"')
    expect(controlsText).toContain(forty)
    expect(controlsText).toContain('Новичок 18')
  })
})
