import { describe, expect, it } from 'vitest'
import { previewFlavorPizzaNumber } from '../../src/core'
import { apply, as, baseState, tryReduce } from '../helpers'
import {
  buttonIsDisabled,
  countOccurrences,
  renderBoard,
  renderFlavorPicker,
  renderPizzaCard,
  screenText,
} from './screen'

describe('CASES №27: доска генерируется из выбранных кусков', () => {
  it('выбор вкуса из меню создаёт доску; preview #N, «Мои куски», без пустых пицц и клика по месту', async () => {
    let state = baseState()
    const emptyPickerText = screenText(await renderFlavorPicker(state))
    expect(emptyPickerText).toContain('Взять кусок')
    expect(emptyPickerText).toContain('Вы ещё не взяли ни одного куска. Нажмите на вкус выше — пицца появится на доске сама.')
    expect(emptyPickerText).toContain('уйдёт в пиццу #1')
    expect(emptyPickerText).toContain('Мои куски')
    expect(previewFlavorPizzaNumber(state, 'margherita')).toBe(1)
    expect(await renderBoard(state)).toBe('')

    state = apply(as(state, 'anya'), { type: 'CLAIM_FLAVOR_SLICE', flavor: 'margherita' })
    expect(state.gathering.pizzas).toHaveLength(1)
    expect(state.gathering.pizzas[0]).toMatchObject({
      id: 'p01',
      halfA: 'margherita',
      halfB: null,
      status: 'ACTIVE',
    })

    const destinations = Object.fromEntries(
      ['margherita', 'pepperoni', 'mushroom', 'bbq_chicken', 'four_cheese', 'hawaiian'].map(
        (flavor) => [flavor, previewFlavorPizzaNumber(state, flavor)],
      ),
    )
    expect(destinations.margherita).toBe(1)
    expect(destinations.pepperoni).toBe(2)

    const pickerHtml = await renderFlavorPicker(state)
    const pickerText = screenText(pickerHtml)
    expect(pickerText).toContain('моих кусков: 1')
    expect(pickerText).toContain('уйдёт в пиццу #1')
    expect(pickerText).toContain('уйдёт в пиццу #2')
    expect(pickerText).toContain('Маргарита · Маргарита · пустая вторая половина (p01), кусок 5')
    expect(pickerText).toContain('Освободить')
    expect(buttonIsDisabled(pickerHtml, 'Маргарита')).toBe(false)

    const cardHtml = await renderPizzaCard(state, 'p01')
    expect(cardHtml).toContain('занят: Аня (вы)')
    expect(cardHtml).toContain('Кусок 5, Маргарита, занят: Аня (вы)')
    const freeButtons = (cardHtml.match(/<button\b[^>]*slice-seat--free[^>]*>/g) ?? [])
    expect(freeButtons.length).toBeGreaterThan(0)
    expect(
      freeButtons.every((tag) => /\sdisabled(?:\s|=|>)/.test(tag)),
    ).toBe(true)

    // Клика по месту нет — такого события ядро не знает.
    const clickSeat = tryReduce(state, {
      type: 'CLAIM_SLICE',
      pizzaId: 'p01',
      sliceIndex: 0,
    } as never)
    expect(clickSeat.error).toBe('Неизвестное событие')

    // Освобождение последней заявки убирает пиццу с доски (пустых активных нет).
    const claimId = state.gathering.claims[0]!.id
    state = apply(as(state, 'anya'), { type: 'RELEASE_CLAIM', claimId })
    expect(state.gathering.pizzas).toHaveLength(0)
    expect(await renderBoard(state)).toBe('')
    const afterPickerText = screenText(await renderFlavorPicker(state))
    expect(afterPickerText).toContain('Вы ещё не взяли ни одного куска.')
    expect(countOccurrences(afterPickerText, 'уйдёт в пиццу #1')).toBeGreaterThan(0)
  })
})
