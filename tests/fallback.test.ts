import { describe, expect, it } from 'vitest'
import type { AppEvent, AppState } from '../src/core'
import {
  addPizza,
  apply,
  as,
  baseState,
  claim,
  closeEarly,
  expectMoneyInvariants,
  money,
  setFallback,
} from './helpers'

describe('автофолбэк', () => {
  it('Боря: 3 пепперони не набрались → перенос на маргариту, пицца спасена', () => {
    let state = baseState()
    // p02 пепперони — 3 куска Бори; p01 маргарита — 3 куска у других
    state = claim(state, 'borya', 'p02', [0, 1, 2])
    state = claim(state, 'anya', 'p01', [0])
    state = claim(state, 'vera', 'p01', [1])
    state = claim(state, 'dasha', 'p01', [2])
    state = closeEarly(state)

    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.result?.fallbacks).toEqual([
      {
        personId: 'borya',
        fromFlavor: 'pepperoni',
        toFlavor: 'margherita',
        count: 3,
        targetPizzaId: 'p01',
        reason: 'moved',
        sourcePizzaIds: ['p02'],
      },
    ])
    const p01 = state.gathering.pizzas.find((pizza) => pizza.id === 'p01')
    const p02 = state.gathering.pizzas.find((pizza) => pizza.id === 'p02')
    expect(p01?.status).toBe('ORDERED')
    expect(p01?.slices.filter((slice) => slice.ownerId === 'borya')).toHaveLength(3)
    expect(p02?.status).toBe('CANCELLED')
    expect(p02?.slices.every((slice) => slice.ownerId === null)).toBe(true)
    expect(state.gathering.result?.eaters).toEqual(['anya', 'borya', 'dasha', 'vera'])
    expect(state.gathering.log.some((entry) => entry.text.includes('перенесены на «Маргарита»'))).toBe(
      true,
    )
    expectMoneyInvariants(money(state))
  })

  it('цель: больше свободных кусков toFlavor → меньше id', () => {
    let state = baseState()
    // p01 маргарита: 3 занято (anya) → свободно 5, после +3 = 6 — цель
    state = claim(state, 'anya', 'p01', [0, 1, 2])
    // p02 пепперони: 3 Бори — провалится
    state = claim(state, 'borya', 'p02', [0, 1, 2])
    // p03 маргарита (добавим третьей? порядок id: p01, p02, затем p03)
    const added = addPizza(state, 'margherita', 'margherita')
    state = added.state
    const p03 = added.pizzaId
    // p03: 4 занято (vera/dasha) → свободно 4, после +3 = 7 — тоже цель
    state = claim(state, 'vera', p03, [0, 1])
    state = claim(state, 'dasha', p03, [2, 3])
    // у p01 свободно 5 > 4, поэтому цель p01 (даже если id меньше и так)
    state = closeEarly(state)
    expect(state.gathering.result?.fallbacks[0]?.targetPizzaId).toBe('p01')

    // Теперь равные свободные места: p01 и p03 по 3 занятых (свободно 5) → меньший id p01.
    let state2 = baseState()
    state2 = claim(state2, 'anya', 'p01', [0, 1, 2])
    state2 = claim(state2, 'borya', 'p02', [0, 1, 2])
    const added2 = addPizza(state2, 'margherita', 'margherita')
    state2 = added2.state
    state2 = claim(state2, 'vera', added2.pizzaId, [0, 1, 2])
    state2 = closeEarly(state2)
    expect(state2.gathering.result?.fallbacks[0]?.targetPizzaId).toBe('p01')
  })

  it('спасённая пицца не становится источником для следующего фолбэка (Боря → Глеб)', () => {
    let state = baseState()
    // p02 пепперони: Боря 3
    state = claim(state, 'borya', 'p02', [0, 1, 2])
    // p01 маргарита: Глеб 3 + Вера 1 = 4; Боря добавит 3 → 7, спасена
    state = claim(state, 'gleb', 'p01', [0, 1, 2])
    state = claim(state, 'vera', 'p01', [3])
    // p03 четыре сыра: Игорь 2 + Катя 1 = 3 — провалится
    const added = addPizza(state, 'four_cheese', 'four_cheese')
    state = added.state
    state = claim(state, 'igor', added.pizzaId, [0, 1])
    state = claim(state, 'katya', added.pizzaId, [2])
    // Глеб: маргарита → четыре сыра
    state = applyFallback(state, 'gleb', 'margherita', 'four_cheese')
    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    const p01 = state.gathering.pizzas.find((pizza) => pizza.id === 'p01')
    expect(p01?.status).toBe('ORDERED')
    expect(p01?.slices.filter((slice) => slice.ownerId === 'gleb')).toHaveLength(3)
    expect(state.gathering.result?.fallbacks.map((f) => f.personId)).toEqual(['borya'])
    expect(state.gathering.result?.eaters).toEqual(['borya', 'gleb', 'vera'])
    expect(state.gathering.pizzas.find((pizza) => pizza.id === added.pizzaId)?.status).toBe(
      'CANCELLED',
    )
    expectMoneyInvariants(money(state))
  })

  it('нет цели → куски освобождены, пицца отменена', () => {
    let state = baseState()
    state = claim(state, 'borya', 'p02', [0, 1, 2])
    // p01 = 1/8, после +3 = 4 <6 — не цель
    state = claim(state, 'anya', 'p01', [0])
    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_NO_ORDER')
    expect(state.gathering.result?.fallbacks[0]).toMatchObject({
      personId: 'borya',
      targetPizzaId: null,
      reason: 'no_target',
    })
    expect(state.gathering.pizzas.every((pizza) => pizza.status === 'CANCELLED')).toBe(true)
    expect(state.gathering.pizzas.every((pizza) => pizza.slices.every((slice) => !slice.ownerId))).toBe(
      true,
    )
  })

  it('минимум 3 считается ПОСЛЕ фолбэков: 2 едока → NO_ORDER, копилка не тронута', () => {
    let state = baseState()
    state.bank.totalKopecks = 500
    state = claim(state, 'borya', 'p02', [0, 1, 2])
    state = claim(state, 'anya', 'p01', [0, 1, 2])
    // после фолбэка p01 6/8, но едоков всего 2 (anya, borya)
    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_NO_ORDER')
    expect(state.gathering.result?.fallbacks[0]).toMatchObject({
      targetPizzaId: 'p01',
      reason: 'moved',
    })
    expect(state.gathering.result?.message).toContain('Не набралось 3 участников')
    expect(state.gathering.pizzas.every((pizza) => pizza.status === 'CANCELLED')).toBe(true)
    expect(Object.values(money(state).persons).every((p) => p.payableKopecks === 0)).toBe(true)
    expect(state.bank.totalKopecks).toBe(500)
    expect(state.bank.contributions).toHaveLength(0)
  })

  it('фолбэк не может выбрать CANCELLED-пиццу целью', () => {
    let state = baseState()
    // p01 маргарита отменена хостом (пустая)
    state = as(state, state.hostId)
    state = applySimple(state, { type: 'CANCEL_PIZZA', pizzaId: 'p01' })
    // p02 пепперони: Боря 3 — провалится; p01 отменена и не цель
    state = claim(state, 'borya', 'p02', [0, 1, 2])
    state = closeEarly(state)
    expect(state.gathering.result?.fallbacks[0]).toMatchObject({
      targetPizzaId: null,
      reason: 'no_target',
    })
  })

  it('настройка фолбэка: задаётся только ACTIVE+OPEN, стирается при уходе', () => {
    let state = baseState()
    state = applyFallback(state, 'anya', 'pepperoni', 'margherita')
    expect(state.participants.find((p) => p.id === 'anya')?.fallback).toEqual({
      fromFlavor: 'pepperoni',
      toFlavor: 'margherita',
    })
    // у Бори сид
    expect(state.participants.find((p) => p.id === 'borya')?.fallback).toEqual({
      fromFlavor: 'pepperoni',
      toFlavor: 'margherita',
    })
    // уход стирает
    state = applySimple(as(state, 'borya'), { type: 'LEAVE' })
    expect(state.participants.find((p) => p.id === 'borya')?.fallback).toBeNull()
    // возврат не восстанавливает
    state = applySimple(as(state, 'borya'), { type: 'REJOIN' })
    expect(state.participants.find((p) => p.id === 'borya')?.fallback).toBeNull()
  })
})

function applyFallback(
  state: AppState,
  actorId: string,
  fromFlavor: string,
  toFlavor: string,
): AppState {
  return setFallback(state, actorId, fromFlavor, toFlavor)
}

function applySimple(state: AppState, event: AppEvent): AppState {
  return apply(state, event)
}
