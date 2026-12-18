import { describe, expect, it } from 'vitest'
import {
  apply,
  as,
  baseState,
  claimSlices,
  closeEarly,
  expectMoneyInvariants,
  money,
  releaseSlice,
  setFallback,
} from './helpers'

describe('автофолбэк на автогенерируемой доске', () => {
  it('Боря: 3 пепперони не набрались → перенос на маргариту, пицца спасена', () => {
    let state = baseState()
    // маргарита набрала 3 куска (p01), пепперони Бори — 3 куска (p02, создана автоматически)
    state = claimSlices(state, 'anya', 'margherita', 1)
    state = claimSlices(state, 'vera', 'margherita', 1)
    state = claimSlices(state, 'dasha', 'margherita', 1)
    state = claimSlices(state, 'borya', 'pepperoni', 3)
    expect(state.gathering.pizzas.map((p) => p.id)).toEqual(['p01', 'p02'])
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
    expect(
      state.gathering.log.some((entry) => entry.text.includes('перенесены на «Маргарита»')),
    ).toBe(true)
    expectMoneyInvariants(money(state))
  })

  it('цель фолбэка: больше свободных кусков toFlavor важнее меньшего id', () => {
    let state = baseState()
    // p01 маргарита: 8 кусков anya, затем dasha/vera создают p02 (4 занято, 4 свободно)
    state = claimSlices(state, 'anya', 'margherita', 8)
    state = claimSlices(state, 'dasha', 'margherita', 2)
    state = claimSlices(state, 'vera', 'margherita', 2)
    // anya освобождает 3 куска в p01 → p01: 5 занято/3 свободно; p02: 4 занято/4 свободно
    for (const sliceIndex of [0, 1, 2]) {
      state = releaseSlice(state, 'anya', 'p01', sliceIndex)
    }
    state = claimSlices(state, 'borya', 'pepperoni', 3) // p03
    state = closeEarly(state)
    const fallback = state.gathering.result?.fallbacks[0]
    expect(fallback).toMatchObject({
      personId: 'borya',
      targetPizzaId: 'p02',
      reason: 'moved',
      sourcePizzaIds: ['p03'],
    })
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    const p02 = state.gathering.pizzas.find((pizza) => pizza.id === 'p02')
    expect(p02?.status).toBe('ORDERED')
    expect(p02?.slices.filter((slice) => slice.ownerId === 'borya')).toHaveLength(3)
    expectMoneyInvariants(money(state))
  })

  it('цель фолбэка: при равных свободных кусках — меньший id', () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 8)
    state = claimSlices(state, 'dasha', 'margherita', 2)
    state = claimSlices(state, 'vera', 'margherita', 2)
    // p01: 4 занято/4 свободно; p02: 4 занято/4 свободно
    for (const sliceIndex of [0, 1, 2, 3]) {
      state = releaseSlice(state, 'anya', 'p01', sliceIndex)
    }
    state = claimSlices(state, 'borya', 'pepperoni', 3) // p03
    state = closeEarly(state)
    expect(state.gathering.result?.fallbacks[0]?.targetPizzaId).toBe('p01')
  })

  it('спасённая пицца не становится источником для следующего фолбэка (Боря → Глеб)', () => {
    let state = baseState()
    // p01 маргарита: Глеб 3 + Вера 1 = 4; Боря добавит 3 → 7, спасена
    state = claimSlices(state, 'gleb', 'margherita', 3)
    state = claimSlices(state, 'vera', 'margherita', 1)
    // p02 пепперони: Боря 3 (создаётся авто)
    state = claimSlices(state, 'borya', 'pepperoni', 3)
    // p03 четыре сыра: Игорь 2 + Катя 1 = 3
    state = claimSlices(state, 'igor', 'four_cheese', 2)
    state = claimSlices(state, 'katya', 'four_cheese', 1)
    state = setFallback(state, 'gleb', 'margherita', 'four_cheese')
    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    const p01 = state.gathering.pizzas.find((pizza) => pizza.id === 'p01')
    expect(p01?.status).toBe('ORDERED')
    expect(p01?.slices.filter((slice) => slice.ownerId === 'gleb')).toHaveLength(3)
    expect(state.gathering.result?.fallbacks.map((f) => f.personId)).toEqual(['borya'])
    expect(state.gathering.result?.eaters).toEqual(['borya', 'gleb', 'vera'])
    expect(state.gathering.pizzas.find((pizza) => pizza.id === 'p03')?.status).toBe('CANCELLED')
    expectMoneyInvariants(money(state))
  })

  it('нет цели → куски освобождены, пиццы отменены', () => {
    let state = baseState()
    state = claimSlices(state, 'borya', 'pepperoni', 3) // p01 3/8
    state = claimSlices(state, 'anya', 'margherita', 1) // p02 1/8, +3 = 4 < 6 — не цель
    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_NO_ORDER')
    expect(state.gathering.result?.fallbacks[0]).toMatchObject({
      personId: 'borya',
      targetPizzaId: null,
      reason: 'no_target',
      sourcePizzaIds: ['p01'],
    })
    expect(state.gathering.pizzas.every((pizza) => pizza.status === 'CANCELLED')).toBe(true)
    expect(
      state.gathering.pizzas.every((pizza) => pizza.slices.every((slice) => !slice.ownerId)),
    ).toBe(true)
  })

  it('минимум 3 считается ПОСЛЕ фолбэков: 2 едока → NO_ORDER, копилка не тронута', () => {
    let state = baseState()
    state.bank.totalKopecks = 500
    state = claimSlices(state, 'anya', 'margherita', 3) // p01
    state = claimSlices(state, 'borya', 'pepperoni', 3) // p02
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
    state = claimSlices(state, 'anya', 'margherita', 1) // p01
    state = apply(as(state, state.hostId), { type: 'CANCEL_PIZZA', pizzaId: 'p01' })
    state = claimSlices(state, 'borya', 'pepperoni', 3) // p02: p01 отменена и не цель
    state = closeEarly(state)
    expect(state.gathering.result?.fallbacks[0]).toMatchObject({
      targetPizzaId: null,
      reason: 'no_target',
      sourcePizzaIds: ['p02'],
    })
  })

  it('настройка фолбэка: задаётся только ACTIVE+OPEN, стирается при уходе', () => {
    let state = baseState()
    state = setFallback(state, 'anya', 'pepperoni', 'margherita')
    expect(state.participants.find((p) => p.id === 'anya')?.fallback).toEqual({
      fromFlavor: 'pepperoni',
      toFlavor: 'margherita',
    })
    expect(state.participants.find((p) => p.id === 'borya')?.fallback).toEqual({
      fromFlavor: 'pepperoni',
      toFlavor: 'margherita',
    })
    state = apply(as(state, 'borya'), { type: 'LEAVE' })
    expect(state.participants.find((p) => p.id === 'borya')?.fallback).toBeNull()
    state = apply(as(state, 'borya'), { type: 'REJOIN' })
    expect(state.participants.find((p) => p.id === 'borya')?.fallback).toBeNull()
  })
})
