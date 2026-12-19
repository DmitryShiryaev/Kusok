import { describe, expect, it } from 'vitest'
import { as, baseState, claimSlices, closeEarly, tryReduce } from '../helpers'
import {
  renderHostPanel,
  renderLogPanel,
  renderMoneyPanel,
  screenText,
} from './screen'

describe('CASES №18: копилка — только накопление', () => {
  it('взносы копятся между сборами, трат/чаевых нет, NO_ORDER не добавляет взнос', async () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 2)
    state = claimSlices(state, 'borya', 'margherita', 2)
    state = claimSlices(state, 'vera', 'margherita', 2)
    state = closeEarly(state)
    expect(state.bank.totalKopecks).toBe(100)
    expect(state.bank.contributions).toHaveLength(1)

    const unknown = tryReduce(as(state, state.hostId), {
      type: 'SPEND_BANK',
      amountKopecks: 100,
    } as never)
    expect(unknown.error).toBe('Неизвестное событие')

    // Новый сбор: копилка и журнал сохраняются, сброса нет.
    state = tryReduce(as(state, state.hostId), {
      type: 'CREATE_GATHERING',
      deadline: state.now + 60 * 60000,
    }).state
    expect(state.gathering.status).toBe('OPEN')
    expect(state.bank.totalKopecks).toBe(100)
    expect(state.bank.contributions).toHaveLength(1)

    // Пустой сбор не трогает копилку.
    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_NO_ORDER')
    expect(state.bank.totalKopecks).toBe(100)
    expect(state.bank.contributions).toHaveLength(1)

    // Второй заказ с избытком добавляет второй взнос; итог = сумме взносов.
    state = tryReduce(as(state, state.hostId), {
      type: 'CREATE_GATHERING',
      deadline: state.now + 60 * 60000,
    }).state
    state = claimSlices(state, 'anya', 'margherita', 2)
    state = claimSlices(state, 'borya', 'margherita', 2)
    state = claimSlices(state, 'vera', 'margherita', 2)
    state = closeEarly(state)
    expect(state.bank.totalKopecks).toBe(200)
    expect(state.bank.contributions).toHaveLength(2)
    expect(new Set(state.bank.contributions.map((item) => item.id)).size).toBe(2)
    expect(state.bank.totalKopecks).toBe(
      state.bank.contributions.reduce((sum, item) => sum + item.amountKopecks, 0),
    )

    const panels = [
      screenText(await renderMoneyPanel(state)),
      screenText(await renderLogPanel(state)),
      screenText(await renderHostPanel(as(state, state.hostId))),
    ].join(' ')
    expect(panels).toContain('В копилку')
    expect(panels).toContain('В копилку офиса: +1 ₽')
    expect(panels.toLowerCase()).not.toContain('списать')
    expect(panels.toLowerCase()).not.toContain('вывести')
    expect(panels.toLowerCase()).not.toContain('чаевые')
  })
})
