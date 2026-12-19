import { describe, expect, it } from 'vitest'
import { formatKopecksExact } from '../../src/core'
import { apply, as, baseState, claimSlices, closeEarly, money } from '../helpers'
import { renderLogPanel, renderMoneyPanel, screenText } from './screen'

describe('CASES №15: «почему у Игоря сумма выросла» — детализация и лог', () => {
  it('дельта Игоря объясняется строками детализации и логом изменений', async () => {
    let state = baseState()
    // 22 заявки: anya 8, borya 4, igor 4, zoya 6 → 3 пиццы, скидка 5%.
    for (let i = 0; i < 8; i += 1) state = claimSlices(state, 'anya', 'margherita', 1)
    for (let i = 0; i < 4; i += 1) state = claimSlices(state, 'borya', 'margherita', 1)
    for (let i = 0; i < 4; i += 1) state = claimSlices(state, 'igor', 'margherita', 1)
    for (let i = 0; i < 6; i += 1) state = claimSlices(state, 'zoya', 'margherita', 1)
    expect(state.gathering.pizzas).toHaveLength(3)
    const before = money(state)
    expect(before.discountPercent).toBe(5)
    const p03 = state.gathering.pizzas.find((pizza) => pizza.id === 'p03')!
    expect(p03.slices.every((slice) => slice.ownerId === 'zoya' || slice.ownerId === null)).toBe(
      true,
    )
    expect(p03.slices.filter((slice) => slice.ownerId === 'zoya')).toHaveLength(6)

    // Хост отменяет p03 (Грибная не набрала бы аналог): скидка 5→0%, доставка 4→3 едока,
    // у Игоря остаются 4 куска, его сумма растёт — видно в логе изменений.
    const logCountBefore = state.gathering.log.length
    state = apply(as(state, state.hostId), { type: 'CANCEL_PIZZA', pizzaId: 'p03' })
    const afterCancel = money(state)
    expect(afterCancel.discountPercent).toBe(0)
    const cancelLog = state.gathering.log
      .slice(logCountBefore)
      .find((entry) => entry.kind === 'host' && entry.text.includes('Хост отменил пиццу'))
    expect(cancelLog).toBeTruthy()
    const igorChange = cancelLog?.changes?.find((change) => change.personId === 'igor')
    expect(igorChange?.deltaKopecks).toBeGreaterThan(0)
    expect(igorChange?.deltaKopecks).toBe(
      (afterCancel.persons.igor?.exactKopecks ?? 0) - (before.persons.igor?.exactKopecks ?? 0),
    )

    // Закрываем сбор: итоговая таблица и детализация по строкам.
    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    const finalMoney = money(state)
    expect(finalMoney.persons.igor).toMatchObject(afterCancel.persons.igor!)
    expect(finalMoney.persons.igor?.slices).toHaveLength(4)

    const logText = screenText(await renderLogPanel(state))
    expect(logText).toContain('Хост отменил пиццу')
    expect(logText).toContain(
      `Игорь +${formatKopecksExact(igorChange?.deltaKopecks ?? 0)}`,
    )
    expect(logText).toContain('пересборка')

    const moneyText = screenText(await renderMoneyPanel(state))
    expect(moneyText).toContain('Игорь')
    expect(moneyText).toContain('Маргарита · Маргарита (p02), кусок')
    expect(moneyText).toContain('Точно (пиццы + доставка)')
    expect(moneyText).toContain('К оплате — вверх до целого рубля')
    expect(moneyText).toContain('В копилку офиса с этой суммы')
    expect(moneyText).toContain('441,66 ₽')
    expect(moneyText).toContain('442,00 ₽')
  })
})
