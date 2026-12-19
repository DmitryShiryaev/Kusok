import { describe, expect, it } from 'vitest'
import { baseState, claimSlices, tryReduce } from '../helpers'
import {
  buttonIsDisabled,
  renderActorControls,
  screenText,
} from './screen'

describe('CASES №19: перемотка назад после закрытия', () => {
  it('пока open перемотка свободна; после closed назад запрещено, кнопка «−5 мин» disabled', async () => {
    let open = baseState()
    open = claimSlices(open, 'anya', 'margherita', 2)
    open = claimSlices(open, 'borya', 'margherita', 2)
    open = claimSlices(open, 'vera', 'margherita', 2)

    const backOpen = tryReduce(open, { type: 'SET_TIME', to: open.now - 5 * 60000 })
    expect(backOpen.error).toBeUndefined()
    expect(backOpen.state.gathering.status).toBe('OPEN')
    expect(backOpen.state.now).toBe(open.now - 5 * 60000)
    const openControls = await renderActorControls(open)
    expect(screenText(openControls)).toContain('осталось до конца сбора')
    expect(buttonIsDisabled(openControls, '−5 мин')).toBe(false)

    const deadline = open.gathering.deadline
    const closed = tryReduce(open, { type: 'SET_TIME', to: deadline + 60000 })
    expect(closed.error).toBeUndefined()
    const closedState = closed.state
    expect(closedState.gathering.status).toBe('CLOSED_ORDER')
    expect(closedState.now).toBe(deadline + 60000)

    const backClosed = tryReduce(closedState, { type: 'SET_TIME', to: deadline - 60000 })
    expect(backClosed.error).toContain('назад после закрытия')
    expect(backClosed.changed).toBe(false)
    expect(backClosed.state).toBe(closedState)
    expect(backClosed.state.now).toBe(deadline + 60000)
    expect(backClosed.state.gathering.status).toBe('CLOSED_ORDER')

    const closedControls = await renderActorControls(closedState)
    expect(buttonIsDisabled(closedControls, '−5 мин')).toBe(true)
    expect(buttonIsDisabled(closedControls, 'К дедлайну')).toBe(true)
    expect(screenText(closedControls)).toContain('сбор закрыт')
  })
})
