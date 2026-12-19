import { describe, expect, it } from 'vitest'
import { as, baseState, claimSlices, closeEarly, tryReduce } from '../helpers'
import {
  renderLogPanel,
  renderMoneyPanel,
  screenText,
} from './screen'

describe('CASES №17: гонка закрытий и копилка', () => {
  it('взнос пишется один раз вместе с закрытием; повторные closing-события идемпотентны', async () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 2)
    state = claimSlices(state, 'borya', 'margherita', 2)
    state = claimSlices(state, 'vera', 'margherita', 2)
    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    const resultMoney = state.gathering.result!.money
    expect(resultMoney.bankContributionKopecks).toBe(100)
    expect(state.bank.totalKopecks).toBe(100)
    expect(state.bank.contributions).toHaveLength(1)
    const contribution = state.bank.contributions[0]!
    expect(contribution).toMatchObject({
      gatheringId: state.gathering.id,
      amountKopecks: 100,
      closedAt: state.gathering.closedAt,
    })
    expect(contribution.id).toBe(`${state.gathering.id}-${state.gathering.closedAt}`)
    expect(state.bank.totalKopecks).toBe(
      state.bank.contributions.reduce((sum, item) => sum + item.amountKopecks, 0),
    )

    // Идемпотентность: повторные закрытия/тики/перемотка не добавляют взнос.
    for (const event of [
      { type: 'CLOSE_EARLY' },
      { type: 'TICK' },
      { type: 'SET_TIME', to: state.now + 10 * 60000 },
    ] as const) {
      const repeated = tryReduce(event.type === 'CLOSE_EARLY' ? as(state, state.hostId) : state, event)
      expect(repeated.state.bank.totalKopecks).toBe(100)
      expect(repeated.state.bank.contributions).toHaveLength(1)
      expect(repeated.state.gathering.status).toBe('CLOSED_ORDER')
    }

    // Гонка из двух состояний не теряет копейки: каждый закрытый снимок валиден и содержит ровно 100.
    const twin = tryReduce(as(structuredClone(state), state.hostId), { type: 'CLOSE_EARLY' })
    expect(twin.state.bank.totalKopecks).toBe(100)
    expect(twin.state.bank.contributions).toHaveLength(1)

    const moneyText = screenText(await renderMoneyPanel(state))
    expect(moneyText).toContain('В копилку')
    expect(moneyText).toContain('+1,00 ₽')
    const logText = screenText(await renderLogPanel(state))
    expect(logText).toContain('В копилку офиса: +1 ₽')
  })
})
