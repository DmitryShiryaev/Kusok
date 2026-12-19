import { describe, expect, it } from 'vitest'
import { formatKopecksExact, occupiedCount } from '../../src/core'
import { apply, as, baseState, claimSlices, money } from '../helpers'
import { renderLogPanel, renderMoneyPanel, screenText } from './screen'

describe('CASES №4: скидка слетела', () => {
  it('живая цена до CLOSE: отмена пиццы снижает тир 5% → 0%, дельты в логе', async () => {
    let state = baseState()
    const eaters = ['anya', 'borya', 'vera']
    for (let i = 0; i < 22; i += 1) {
      state = claimSlices(state, eaters[i % eaters.length]!, 'margherita', 1)
    }
    expect(state.gathering.pizzas).toHaveLength(3)
    const p03 = state.gathering.pizzas.find((pizza) => occupiedCount(pizza) < 8)!
    expect(p03.id).toBe('p03')
    expect(occupiedCount(p03)).toBe(6)

    const before = money(state)
    expect(before.discountPercent).toBe(5)
    expect(before.discountKopecks).toBe(10350)
    const beforeMoneyText = screenText(await renderMoneyPanel(state))
    expect(beforeMoneyText).toContain('предварительно, сумма изменится до закрытия')
    expect(beforeMoneyText).toContain('Скидка 5%')
    expect(beforeMoneyText).toContain('−103,50 ₽')

    const logCountBefore = state.gathering.log.length
    state = apply(as(state, state.hostId), { type: 'CANCEL_PIZZA', pizzaId: p03.id })
    const after = money(state)
    expect(after.discountPercent).toBe(0)
    expect(after.discountKopecks).toBe(0)
    expect(after.orderedPizzaIds).toHaveLength(2)

    const cancelLog = state.gathering.log
      .slice(logCountBefore)
      .find((entry) => entry.kind === 'host')
    expect(cancelLog).toBeTruthy()
    expect(cancelLog?.changes?.length).toBeGreaterThan(0)
    for (const change of cancelLog?.changes ?? []) {
      const prev = before.persons[change.personId]?.exactKopecks ?? 0
      const next = after.persons[change.personId]?.exactKopecks ?? 0
      expect(change.deltaKopecks).toBe(next - prev)
    }
    const anyaChange = cancelLog?.changes?.find((change) => change.personId === 'anya')
    expect(anyaChange?.deltaKopecks).toBeGreaterThan(0)

    const afterMoneyText = screenText(await renderMoneyPanel(state))
    expect(afterMoneyText).toContain('Скидка 0%')
    expect(afterMoneyText).toContain('−0,00 ₽')
    expect(afterMoneyText).toContain('предварительно, сумма изменится до закрытия')

    const logText = screenText(await renderLogPanel(state))
    expect(logText).toContain(`Аня +${formatKopecksExact(anyaChange?.deltaKopecks ?? 0)}`)
    expect(logText).toContain('Хост отменил пиццу')
  })
})
