import { describe, expect, it } from 'vitest'
import { sliceFlavorId } from '../src/core/menu'
import {
  apply,
  as,
  baseState,
  claimSlices,
  closeEarly,
  expectMoneyInvariants,
  money,
  setFallback,
} from './helpers'

describe('автофолбэк поверх канонической упаковки (D5+D22)', () => {
  it('P1 → свободный слот READY-пиццы M6: Borya перенесён, P-пицца отменена', () => {
    let state = baseState()
    // M6: полная половина 4 + остаток 2 → одна пицца 6/8 с 2 свободными слотами margherita
    state = claimSlices(state, 'anya', 'margherita', 3)
    state = claimSlices(state, 'vera', 'margherita', 3)
    // P1: одиночная половина 1/8 — провалится
    state = claimSlices(state, 'borya', 'pepperoni', 1)
    expect(state.gathering.pizzas.map((p) => p.id)).toEqual(['p01', 'p02'])
    state = closeEarly(state)

    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.result?.fallbacks).toEqual([
      {
        personId: 'borya',
        fromFlavor: 'pepperoni',
        toFlavor: 'margherita',
        count: 1,
        targetPizzaId: 'p01',
        reason: 'moved',
        sourcePizzaIds: ['p02'],
      },
    ])
    const p01 = state.gathering.pizzas.find((pizza) => pizza.id === 'p01')
    const p02 = state.gathering.pizzas.find((pizza) => pizza.id === 'p02')
    expect(p01?.status).toBe('ORDERED')
    expect(p01?.slices.some((slice) => slice.ownerId === 'borya')).toBe(true)
    expect(p02?.status).toBe('CANCELLED')
    expect(p02?.cancelReason).toBe('underfilled')
    expect(
      state.gathering.log.some(
        (entry) => entry.kind === 'fallback' && entry.text.includes('перенесены на «Маргарита»'),
      ),
    ).toBe(true)
    expect(state.gathering.log.some((entry) => entry.kind === 'repack')).toBe(true)
    expectMoneyInvariants(money(state))
  })

  it('P2 → недобранная целая гавайская H4 спасается до H6 в заказе', () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'hawaiian', 1)
    state = claimSlices(state, 'vera', 'hawaiian', 1)
    state = claimSlices(state, 'dasha', 'hawaiian', 1)
    state = claimSlices(state, 'katya', 'hawaiian', 1)
    state = claimSlices(state, 'borya', 'pepperoni', 2)
    state = setFallback(state, 'borya', 'pepperoni', 'hawaiian')
    // p01 — одиночная половина P2, p02 — целая гавайская H4
    expect(state.gathering.pizzas.map((p) => p.id)).toEqual(['p01', 'p02'])
    state = closeEarly(state)

    expect(state.gathering.status).toBe('CLOSED_ORDER')
    const fallback = state.gathering.result?.fallbacks[0]
    expect(fallback).toMatchObject({
      personId: 'borya',
      targetPizzaId: 'p02',
      reason: 'moved',
      count: 2,
      sourcePizzaIds: ['p01'],
    })
    const p02 = state.gathering.pizzas.find((pizza) => pizza.id === 'p02')
    expect(p02?.status).toBe('ORDERED')
    expect(p02?.slices.filter((slice) => slice.ownerId === 'borya')).toHaveLength(2)
    expect(
      p02?.slices
        .filter((slice) => slice.ownerId === 'borya')
        .every((slice) => sliceFlavorId(p02, slice.index) === 'hawaiian'),
    ).toBe(true)
    expect(state.gathering.pizzas.find((pizza) => pizza.id === 'p01')?.status).toBe('CANCELLED')
    expect(state.gathering.result?.orderedPizzaIds).toEqual(['p02'])
    expectMoneyInvariants(money(state))
  })

  it('каноническая упаковка уже спаривает P3+M3 в 6/8 — фолбэк не требуется', () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 1)
    state = claimSlices(state, 'vera', 'margherita', 1)
    state = claimSlices(state, 'dasha', 'margherita', 1)
    state = claimSlices(state, 'borya', 'pepperoni', 3)
    expect(state.gathering.pizzas).toHaveLength(1)
    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.result?.fallbacks).toEqual([])
    const p01 = state.gathering.pizzas[0]
    expect(p01?.status).toBe('ORDERED')
    expect([p01?.halfA, p01?.halfB].sort()).toEqual(['margherita', 'pepperoni'])
    expect(p01?.slices.filter((slice) => slice.ownerId === 'borya')).toHaveLength(3)
    expect(p01?.slices.filter((slice) => slice.ownerId === 'borya').every((slice) => sliceFlavorId(p01, slice.index) === 'pepperoni')).toBe(true)
  })

  it('нет цели: P3 fallback→M, но в половине M2 свободно только 2 слота → куски освобождены', () => {
    let state = baseState()
    state = claimSlices(state, 'borya', 'pepperoni', 3) // p01 P3
    state = claimSlices(state, 'anya', 'margherita', 1)
    state = claimSlices(state, 'vera', 'margherita', 1) // p02 M2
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

  it('минимум 3 считается ПОСЛЕ фолбэков: фолбэк спас H4→H6, но едоков 2 → NO_ORDER', () => {
    let state = baseState()
    // Копилка уже содержит взнос прошлого сбора — NO_ORDER не должен её трогать.
    state.bank.totalKopecks = 500
    state.bank.contributions.push({
      id: 'prev-gathering',
      gatheringId: 'prev',
      amountKopecks: 500,
      closedAt: state.now - 60000,
    })
    state = claimSlices(state, 'anya', 'hawaiian', 4) // заявки одного anya
    state = claimSlices(state, 'borya', 'pepperoni', 2) // p01 P2, p02 H4
    state = setFallback(state, 'borya', 'pepperoni', 'hawaiian')
    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_NO_ORDER')
    expect(state.gathering.result?.fallbacks[0]).toMatchObject({
      targetPizzaId: 'p02',
      reason: 'moved',
    })
    expect(state.gathering.result?.message).toContain('Не набралось 3 участников')
    expect(state.gathering.pizzas.every((pizza) => pizza.status === 'CANCELLED')).toBe(true)
    expect(Object.values(money(state).persons).every((p) => p.payableKopecks === 0)).toBe(true)
    expect(state.bank.totalKopecks).toBe(500)
    expect(state.bank.contributions).toHaveLength(1)
    expect(state.bank.contributions[0]?.gatheringId).toBe('prev')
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
