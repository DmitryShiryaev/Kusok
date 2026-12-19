import { describe, expect, it } from 'vitest'
import { occupiedCount } from '../../src/core'
import {
  apply,
  as,
  baseState,
  claimSlices,
  money,
  tryReduce,
} from '../helpers'
import { renderBoard, screenText } from './screen'

describe('CASES №1: дедлайн, пицца 5/8', () => {
  it('5/8 к дедлайну отменяется, держатели платят 0, бейдж «Не набралась»', async () => {
    let state = baseState()
    // Гавайская — только целиком: остаток 5 заявок даёт каноническую пиццу 5/8.
    state = claimSlices(state, 'anya', 'hawaiian', 2)
    state = claimSlices(state, 'borya', 'hawaiian', 2)
    state = claimSlices(state, 'vera', 'hawaiian', 1)
    expect(state.gathering.pizzas).toHaveLength(1)
    expect(state.gathering.pizzas[0]?.halfA).toBe('hawaiian')
    expect(state.gathering.pizzas[0]?.halfB).toBe('hawaiian')
    expect(occupiedCount(state.gathering.pizzas[0]!)).toBe(5)

    // За 12 минут до дедлайна: счётчик «5/8 · до порога 6» и остаток времени.
    state = apply(state, { type: 'SET_TIME', to: state.gathering.deadline - 12 * 60000 })
    const beforeText = screenText(await renderBoard(state))
    expect(beforeText).toContain('5/8 · до порога 6')
    expect(beforeText).toContain('осталось 12 мин')
    expect(beforeText).toContain('Пицце не хватает 1 кусков до порога 6')

    // Ровно дедлайн: сбор закрывается, пицца не набрала 6 → CANCELLED.
    const closed = tryReduce(state, { type: 'SET_TIME', to: state.gathering.deadline })
    expect(closed.error).toBeUndefined()
    state = closed.state
    expect(state.gathering.status).toBe('CLOSED_NO_ORDER')
    expect(state.gathering.closeReason).toBe('deadline')
    const pizza = state.gathering.pizzas[0]!
    expect(pizza.status).toBe('CANCELLED')
    expect(pizza.cancelReason).toBe('underfilled')
    expect(occupiedCount(pizza)).toBe(0)
    expect(pizza.slices.every((slice) => slice.ownerId === null && !slice.claimId)).toBe(true)

    const finalMoney = money(state)
    expect(finalMoney.invoiceKopecks).toBe(0)
    expect(finalMoney.deliveryTotalKopecks).toBe(0)
    expect(finalMoney.eaters).toEqual([])
    expect(
      Object.values(finalMoney.persons).every((person) => person.payableKopecks === 0),
    ).toBe(true)
    expect(finalMoney.persons.anya?.pizzaKopecks).toBe(0)
    expect(finalMoney.persons.borya?.pizzaKopecks).toBe(0)
    expect(finalMoney.persons.vera?.pizzaKopecks).toBe(0)
    expect(state.bank.totalKopecks).toBe(0)

    const afterText = screenText(await renderBoard(state))
    expect(afterText).toContain('Не набралась')
    expect(afterText).toContain('0/8 · не в заказе')
    expect(afterText).toContain('сбор закрыт')

    // Клик после закрытия отклонён.
    const late = tryReduce(as(state, 'dasha'), {
      type: 'CLAIM_FLAVOR_SLICE',
      flavor: 'hawaiian',
    })
    expect(late.error).toBe('Сбор уже закрыт')
  })
})
