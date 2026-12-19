import { describe, expect, it } from 'vitest'
import { baseState, claimSlices } from '../helpers'
import {
  countOccurrences,
  renderBoard,
  renderFlavorPicker,
  renderPizzaCard,
  screenText,
} from './screen'

describe('CASES №13: Вера-вегетарианка и гавайская', () => {
  it('vegetarian-бейдж без enforcement; гавайская только целиком, без смешивания', async () => {
    let state = baseState()
    // Вера может осознанно взять мясной кусок — dietary-запрета нет.
    state = claimSlices(state, 'vera', 'pepperoni', 1)
    expect(state.gathering.claims.some((claim) => claim.ownerId === 'vera' && claim.flavor === 'pepperoni')).toBe(
      true,
    )

    // Пара вегетарианских половин: листики у половин и бейдж на карточке.
    state = claimSlices(state, 'anya', 'margherita', 4)
    state = claimSlices(state, 'borya', 'four_cheese', 4)
    // Женя защищает гавайскую: только целая пицца, не смешивается с другими вкусами.
    state = claimSlices(state, 'zhenya', 'hawaiian', 1)

    expect(state.gathering.pizzas).toHaveLength(3)
    const hawaiianPizza = state.gathering.pizzas.find(
      (pizza) => pizza.halfA === 'hawaiian' || pizza.halfB === 'hawaiian',
    )!
    expect(hawaiianPizza.halfA).toBe('hawaiian')
    expect(hawaiianPizza.halfB).toBe('hawaiian')
    for (const pizza of state.gathering.pizzas) {
      const halves = [pizza.halfA, pizza.halfB]
      if (halves.includes('hawaiian')) {
        expect(pizza.halfA).toBe('hawaiian')
        expect(pizza.halfB).toBe('hawaiian')
        expect(pizza.halfA).toBe(pizza.halfB)
      }
    }

    const boardHtml = await renderBoard(state)
    const boardText = screenText(boardHtml)
    expect(boardText).toContain('вегетарианская')
    expect(boardHtml).toContain('Вегетарианская половина')
    expect(countOccurrences(boardHtml, 'aria-label="Вегетарианская половина"')).toBe(2)
    expect(boardText).not.toContain('Гавайская /')

    const hawaiianHtml = await renderPizzaCard(state, hawaiianPizza.id)
    expect(screenText(hawaiianHtml)).toContain('Гавайская')
    expect(screenText(hawaiianHtml)).not.toContain('Левая:')
    expect(screenText(hawaiianHtml)).not.toContain('Правая:')
    expect(screenText(hawaiianHtml)).not.toContain('пустая половина')

    // В меню вкусов листик только у вегетарианских вкусов (3 из 6).
    const pickerHtml = await renderFlavorPicker(state)
    expect(countOccurrences(pickerHtml, 'aria-label="Вегетарианский вкус"')).toBe(3)
    expect(screenText(pickerHtml)).toContain('Взять кусок')
  })
})
