import { describe, expect, it } from 'vitest'
import { as, baseState, claimSlices, closeEarly } from '../helpers'
import {
  countOccurrences,
  renderAll,
  renderBoard,
  renderFlavorPicker,
  renderPizzaCard,
  screenText,
} from './screen'

function isButtonDisabledTag(tag: string): boolean {
  return /\sdisabled(?:\s|=|>)/.test(tag)
}

describe('CASES №23: рендер пиццы и выбора кусков', () => {
  it('SVG-пицца, 8 круглых мест, подсказки, «уйдёт в пиццу #N», «Мои куски», перемещения', async () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 1)
    const cardHtml = await renderPizzaCard(state, 'p01')
    expect(cardHtml).toContain('class="pizza-art"')
    expect(cardHtml).toContain('viewBox="0 0 200 200"')
    expect(cardHtml).toContain('progress-ring')
    expect(cardHtml).toContain('stroke-dasharray')
    expect(countOccurrences(cardHtml, 'aria-label="Кусок ')).toBe(8)
    expect(cardHtml).toContain('slice-seat--claimed')
    expect(cardHtml).toContain('slice-seat--free')
    const seatTags = cardHtml.match(/<button\b[^>]*class="slice-seat[^>]*>/g) ?? []
    expect(seatTags).toHaveLength(8)
    const freeSeats = seatTags.filter((tag) => tag.includes('slice-seat--free'))
    expect(freeSeats).toHaveLength(7)
    // Свободные места — информационные, не кликабельны.
    expect(freeSeats.every((tag) => isButtonDisabledTag(tag))).toBe(true)
    // Свой CLAIMED-кусок кликабелен (освободить).
    const claimedSeats = seatTags.filter((tag) => tag.includes('slice-seat--claimed'))
    expect(claimedSeats).toHaveLength(1)
    expect(claimedSeats.every((tag) => !isButtonDisabledTag(tag))).toBe(true)

    const cardText = screenText(cardHtml)
    expect(cardText).toContain('1/8 · одиночная половина')
    expect(cardText).toContain(
      'Одиночная половина без пары: при закрытии не наберёт 6 и будет отменена; другой вкус может собрать пару при пересборке',
    )
    expect(cardText).toContain('Правая: пустая половина')
    expect(cardText).toContain('пусто')
    expect(cardText).toContain('пицца целиком: 345 ₽')

    const pickerHtml = await renderFlavorPicker(state)
    const pickerText = screenText(pickerHtml)
    expect(pickerText).toContain('Взять кусок')
    expect(pickerText).toContain('уйдёт в пиццу #1')
    expect(pickerText).toContain('Мои куски')
    expect(pickerText).toContain('моих кусков: 1')
    expect(pickerText).toContain('Освободить')
    expect(countOccurrences(pickerHtml, 'aria-label="Вегетарианский вкус"')).toBe(3)

    // Обычная недобранная пицца: «Пицце не хватает K кусков до порога 6».
    let hawaiianPart = baseState()
    hawaiianPart = claimSlices(hawaiianPart, 'zhenya', 'hawaiian', 3)
    const hawaiianCard = screenText(await renderPizzaCard(hawaiianPart, 'p01'))
    expect(hawaiianCard).toContain('3/8 · до порога 6')
    expect(hawaiianCard).toContain('Пицце не хватает 3 кусков до порога 6')

    // Перемещённые пересборкой куски подсвечены и помечены в «Моих кусках».
    let moved = baseState()
    moved = claimSlices(moved, 'anya', 'pepperoni', 4)
    moved = claimSlices(moved, 'borya', 'margherita', 2)
    expect(moved.gathering.movedClaimIds.length).toBeGreaterThan(0)
    const movedBoardHtml = await renderBoard(moved)
    expect(countOccurrences(movedBoardHtml, 'slice-seat--moved')).toBe(
      moved.gathering.movedClaimIds.length,
    )
    const movedPicker = screenText(await renderFlavorPicker(as(moved, 'anya')))
    expect(movedPicker).toContain('перемещён')

    // CANCELLED: grayscale-класс, disabled-места, бейдж «Не набралась».
    let cancelled = baseState()
    cancelled = claimSlices(cancelled, 'anya', 'margherita', 2)
    cancelled = claimSlices(cancelled, 'borya', 'margherita', 2)
    cancelled = claimSlices(cancelled, 'vera', 'margherita', 2)
    cancelled = claimSlices(cancelled, 'dasha', 'pepperoni', 1)
    cancelled = closeEarly(cancelled)
    const cancelledPizza = cancelled.gathering.pizzas.find((pizza) => pizza.status === 'CANCELLED')!
    const orderedPizza = cancelled.gathering.pizzas.find((pizza) => pizza.status === 'ORDERED')!
    const cancelledHtml = await renderPizzaCard(cancelled, cancelledPizza.id)
    expect(cancelledHtml).toContain('pizza-art--cancelled')
    expect(screenText(cancelledHtml)).toContain('Не набралась')
    const cancelledSeats = cancelledHtml.match(/<button\b[^>]*class="slice-seat[^>]*>/g) ?? []
    expect(cancelledSeats).toHaveLength(8)
    expect(cancelledSeats.every((tag) => isButtonDisabledTag(tag))).toBe(true)
    const orderedHtml = await renderPizzaCard(cancelled, orderedPizza.id)
    expect(orderedHtml).not.toContain('pizza-art--cancelled')
    expect(screenText(orderedHtml)).toContain('В заказе')

    // Никаких фото/canvas/emoji-костылей: только SVG + подписи.
    const allHtml = await renderAll(cancelled)
    expect(allHtml).not.toContain('<img')
    expect(allHtml).not.toContain('<canvas')
  })
})
