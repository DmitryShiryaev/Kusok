import { describe, expect, it } from 'vitest'
import {
  assertInvariants,
  isValidState,
  type AppState,
} from '../../src/core'
import { apply, as, baseState, claimSlices, closeEarly, money } from '../helpers'
import {
  countOccurrences,
  renderBoard,
  renderHostPanel,
  renderMoneyPanel,
  screenText,
} from './screen'

describe('CASES №16: 30 человек, 6 пицц, перезагрузка', () => {
  it('ростер 30, 6 карточек по 8 мест, состояние сериализуется и валидно', async () => {
    let state = baseState()
    state = as(state, state.hostId)
    for (let i = 1; i <= 18; i += 1) {
      state = apply(state, { type: 'ADD_PARTICIPANT', name: `Новичок ${i}` })
    }
    expect(state.participants).toHaveLength(30)
    expect(state.participants[29]?.id).toBe('custom-18')

    const flavors = [
      'margherita',
      'pepperoni',
      'mushroom',
      'bbq_chicken',
      'four_cheese',
      'hawaiian',
    ]
    for (let flavorIndex = 0; flavorIndex < flavors.length; flavorIndex += 1) {
      const flavor = flavors[flavorIndex]!
      for (let i = 0; i < 8; i += 1) {
        const actor = state.participants[(flavorIndex * 8 + i) % 30]!.id
        state = claimSlices(state, actor, flavor, 1)
      }
    }
    expect(state.gathering.pizzas).toHaveLength(6)
    expect(state.gathering.pizzas.every((pizza) => pizza.slices.filter((s) => s.ownerId).length === 8)).toBe(
      true,
    )
    const liveMoney = money(state)
    expect(liveMoney.discountPercent).toBe(10)
    expect(liveMoney.orderedPizzaIds).toHaveLength(6)

    // «Перезагрузка»: JSON-сериализация и проверка валидности/инвариантов.
    const openReloaded = JSON.parse(JSON.stringify(state)) as AppState
    expect(isValidState(openReloaded)).toBe(true)
    assertInvariants(openReloaded)
    expect(openReloaded.participants).toHaveLength(30)
    expect(openReloaded.gathering.pizzas).toHaveLength(6)

    const boardHtml = await renderBoard(openReloaded)
    expect(countOccurrences(boardHtml, 'data-pizza-id=')).toBe(6)
    expect(countOccurrences(boardHtml, 'aria-label="Кусок ')).toBe(48)
    const hostView = as(openReloaded, openReloaded.hostId)
    const hostText = screenText(await renderHostPanel(hostView))
    expect(hostText).toContain('30/30')
    expect(hostText).toContain('Лимит ростера 30 участников достигнут.')
    const moneyText = screenText(await renderMoneyPanel(openReloaded))
    expect(moneyText).toContain('Скидка 10%')
    expect(moneyText).toContain('Набрано пицц')

    state = closeEarly(openReloaded)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.result?.orderedPizzaIds).toHaveLength(6)
    const closedReloaded = JSON.parse(JSON.stringify(state)) as AppState
    expect(isValidState(closedReloaded)).toBe(true)
    assertInvariants(closedReloaded)
    expect(closedReloaded.gathering.pizzas).toHaveLength(6)
    expect(closedReloaded.gathering.result?.money.persons).toHaveProperty('custom-18')

    const closedBoardText = screenText(await renderBoard(closedReloaded))
    expect(countOccurrences(closedBoardText, 'В заказе')).toBe(6)
    expect(closedBoardText).toContain('8/8 · заказ отправлен')
  })
})
