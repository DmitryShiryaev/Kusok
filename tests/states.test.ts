import { describe, expect, it } from 'vitest'
import {
  occupiedCount,
  sliceState,
  type AppState,
} from '../src/core'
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
  tryReduce,
} from './helpers'

describe('кусок и гонка', () => {
  it('двое нажали один кусок: первый победил, второй видит «занят»', () => {
    let state = as(baseState(), 'anya')
    state = apply(state, { type: 'CLAIM_SLICE', pizzaId: 'p01', sliceIndex: 0 })
    state = as(state, 'borya')
    const second = tryReduce(state, { type: 'CLAIM_SLICE', pizzaId: 'p01', sliceIndex: 0 })
    expect(second.error).toContain('Кусок занят: Аня')
    expect(second.state.gathering.pizzas[0]?.slices[0]?.ownerId).toBe('anya')

    const own = tryReduce(as(state, 'anya'), {
      type: 'CLAIM_SLICE',
      pizzaId: 'p01',
      sliceIndex: 0,
    })
    expect(own.error).toContain('уже ваш')

    const releaseForeign = tryReduce(state, {
      type: 'RELEASE_SLICE',
      pizzaId: 'p01',
      sliceIndex: 0,
    })
    expect(releaseForeign.error).toContain('чужой')

    state = as(state, 'anya')
    state = apply(state, { type: 'RELEASE_SLICE', pizzaId: 'p01', sliceIndex: 0 })
    expect(state.gathering.pizzas[0]?.slices[0]?.ownerId).toBeNull()
  })

  it('COMMON у ничьих кусков в заказе, клик после закрытия отклонён', () => {
    let state = baseState()
    state = claim(state, 'anya', 'p01', [0, 1])
    state = claim(state, 'borya', 'p01', [2, 3])
    state = claim(state, 'vera', 'p01', [4, 5])
    state = closeEarly(state)
    const p01 = state.gathering.pizzas.find((pizza) => pizza.id === 'p01')
    expect(p01?.status).toBe('ORDERED')
    expect(sliceState(p01!, 0)).toBe('ORDERED')
    expect(sliceState(p01!, 6)).toBe('COMMON')
    expect(sliceState(p01!, 7)).toBe('COMMON')
    expect(occupiedCount(p01!)).toBe(6)

    const attempt = tryReduce(as(state, 'anya'), {
      type: 'CLAIM_SLICE',
      pizzaId: 'p01',
      sliceIndex: 6,
    })
    expect(attempt.error).toBe('Сбор уже закрыт')
    expect(attempt.state.gathering.pizzas.find((pizza) => pizza.id === 'p01')?.slices[6]?.ownerId).toBeNull()
  })
})

describe('пицца: вкусы, половины, отмена', () => {
  it('гавайская только целиком: нельзя создать/сделать половинкой', () => {
    const state = baseState()
    const bad = tryReduce(as(state, state.hostId), {
      type: 'ADD_PIZZA',
      halfA: 'hawaiian',
      halfB: 'margherita',
    })
    expect(bad.error).toContain('Гавайская только целиком')

    const good = addPizza(state, 'hawaiian', 'hawaiian')
    expect(good.state.gathering.pizzas.find((p) => p.id === good.pizzaId)?.halfA).toBe('hawaiian')

    const badEdit = tryReduce(as(good.state, state.hostId), {
      type: 'SET_PIZZA_FLAVORS',
      pizzaId: 'p01',
      halfA: 'hawaiian',
      halfB: 'margherita',
    })
    expect(badEdit.error).toContain('Гавайская только целиком')

    const wholeHawaiian = apply(as(good.state, state.hostId), {
      type: 'SET_PIZZA_FLAVORS',
      pizzaId: 'p01',
      halfA: 'hawaiian',
      halfB: 'hawaiian',
    })
    expect(wholeHawaiian.gathering.pizzas.find((p) => p.id === 'p01')?.halfA).toBe('hawaiian')

    const claimed = claim(wholeHawaiian, 'anya', 'p01', [0])
    const changeOccupied = tryReduce(as(claimed, state.hostId), {
      type: 'SET_PIZZA_FLAVORS',
      pizzaId: 'p01',
      halfA: 'margherita',
      halfB: 'margherita',
    })
    expect(changeOccupied.error).toContain('только пока пицца пуста')

    const emptyHawaiian = apply(as(wholeHawaiian, state.hostId), {
      type: 'SET_PIZZA_FLAVORS',
      pizzaId: 'p01',
      halfA: 'margherita',
      halfB: 'margherita',
    })
    expect(emptyHawaiian.gathering.pizzas.find((p) => p.id === 'p01')?.halfA).toBe('margherita')
  })

  it('занятая половина заблокирована, пустая редактируется', () => {
    let state = claim(baseState(), 'anya', 'p01', [0]) // p01: right (halfB) занята
    const host = as(state, state.hostId)
    const locked = tryReduce(host, {
      type: 'SET_PIZZA_FLAVORS',
      pizzaId: 'p01',
      halfA: 'margherita',
      halfB: 'four_cheese',
    })
    expect(locked.error).toContain('На правой половине')

    state = apply(host, {
      type: 'SET_PIZZA_FLAVORS',
      pizzaId: 'p01',
      halfA: 'four_cheese',
      halfB: 'margherita',
    })
    const p01 = state.gathering.pizzas.find((p) => p.id === 'p01')
    expect(p01?.halfA).toBe('four_cheese')
    expect(p01?.halfB).toBe('margherita')
  })

  it('отмена занятой пиццы освобождает куски и запрещает claim', () => {
    let state = claim(baseState(), 'anya', 'p01', [0, 1])
    state = as(state, state.hostId)
    state = apply(state, { type: 'CANCEL_PIZZA', pizzaId: 'p01' })
    const p01 = state.gathering.pizzas.find((p) => p.id === 'p01')
    expect(p01?.status).toBe('CANCELLED')
    expect(p01?.slices.every((slice) => slice.ownerId === null)).toBe(true)
    state = as(state, 'anya')
    const attempt = tryReduce(state, { type: 'CLAIM_SLICE', pizzaId: 'p01', sliceIndex: 0 })
    expect(attempt.error).toContain('Пицца отменена')
  })

  it('убирать можно только пустую/отменённую пиццу', () => {
    let state = baseState()
    const host = as(state, state.hostId)
    const removed = apply(host, { type: 'REMOVE_PIZZA', pizzaId: 'p01' })
    expect(removed.gathering.pizzas.map((p) => p.id)).toEqual(['p02'])

    state = claim(removed, 'anya', 'p02', [0])
    const blocked = tryReduce(as(state, state.hostId), { type: 'REMOVE_PIZZA', pizzaId: 'p02' })
    expect(blocked.error).toContain('не пуста')
  })
})

describe('участник: уход, возврат, фолбэк', () => {
  it('уход до закрытия освобождает куски и стирает фолбэк; возврат не восстанавливает', () => {
    let state = claim(baseState(), 'borya', 'p02', [0, 1, 2])
    state = setFallback(state, 'borya', 'mushroom', 'margherita')
    state = as(state, 'borya')
    state = apply(state, { type: 'LEAVE' })
    const borya = state.participants.find((p) => p.id === 'borya')
    expect(borya?.status).toBe('LEFT')
    expect(borya?.fallback).toBeNull()
    expect(state.gathering.pizzas.every((p) => p.slices.every((s) => s.ownerId !== 'borya'))).toBe(
      true,
    )
    const claimWhileLeft = tryReduce(state, { type: 'CLAIM_SLICE', pizzaId: 'p02', sliceIndex: 0 })
    expect(claimWhileLeft.error).toContain('вернитесь в сбор')

    state = apply(state, { type: 'REJOIN' })
    expect(state.participants.find((p) => p.id === 'borya')?.status).toBe('ACTIVE')
    expect(state.participants.find((p) => p.id === 'borya')?.fallback).toBeNull()
    expect(state.gathering.pizzas.every((p) => p.slices.every((s) => s.ownerId !== 'borya'))).toBe(
      true,
    )
  })

  it('уход после закрытия: долг заморожен, возврат read-only', () => {
    let state = claim(baseState(), 'anya', 'p01', [0, 1])
    state = claim(state, 'borya', 'p01', [2, 3])
    state = claim(state, 'vera', 'p01', [4, 5])
    state = closeEarly(state)
    const beforeMoney = money(state)
    const beforeBank = state.bank.totalKopecks
    const boryaDebt = state.gathering.result?.money.persons.borya?.payableKopecks

    state = apply(as(state, 'borya'), { type: 'LEAVE' })
    expect(state.participants.find((p) => p.id === 'borya')?.status).toBe('LEFT')
    expect(state.gathering.result?.money.persons.borya?.payableKopecks).toBe(boryaDebt)
    expect(money(state)).toEqual(beforeMoney)
    expect(state.bank.totalKopecks).toBe(beforeBank)
    expect(state.gathering.pizzas.find((p) => p.id === 'p01')?.slices[2]?.ownerId).toBe('borya')

    state = apply(state, { type: 'REJOIN' })
    expect(state.participants.find((p) => p.id === 'borya')?.status).toBe('ACTIVE')
    const attempt = tryReduce(state, { type: 'CLAIM_SLICE', pizzaId: 'p01', sliceIndex: 6 })
    expect(attempt.error).toBe('Сбор уже закрыт')
  })

  it('настройка фолбэка недоступна LEFT/закрытому сбору', () => {
    let state = apply(as(baseState(), 'borya'), { type: 'LEAVE' })
    const whileLeft = tryReduce(state, {
      type: 'SET_FALLBACK',
      fromFlavor: 'pepperoni',
      toFlavor: 'margherita',
    })
    expect(whileLeft.error).toContain('вернитесь в сбор')

    state = closeEarly(baseState())
    const closed = tryReduce(as(state, 'anya'), {
      type: 'SET_FALLBACK',
      fromFlavor: 'pepperoni',
      toFlavor: 'margherita',
    })
    expect(closed.error).toBe('Сбор уже закрыт')
  })
})

describe('хост и ростер', () => {
  it('финансовые/хост-действия только для хоста', () => {
    let state = as(baseState(), 'borya')
    for (const event of [
      { type: 'ADD_PIZZA', halfA: 'margherita', halfB: 'margherita' },
      { type: 'CANCEL_PIZZA', pizzaId: 'p01' },
      { type: 'REMOVE_PIZZA', pizzaId: 'p01' },
      { type: 'EXTEND_DEADLINE', deadline: state.gathering.deadline + 60000 },
      { type: 'CLOSE_EARLY' },
      { type: 'ADD_PARTICIPANT', name: 'Новый' },
    ] as const) {
      const result = tryReduce(state, event)
      expect(result.error).toContain('только хосту')
    }
    state = as(state, 'anya')
    const extended = apply(state, {
      type: 'EXTEND_DEADLINE',
      deadline: state.gathering.deadline + 5 * 60000,
    })
    expect(extended.gathering.deadline).toBe(state.gathering.deadline + 5 * 60000)
    const backwards = tryReduce(extended, {
      type: 'EXTEND_DEADLINE',
      deadline: extended.gathering.deadline - 1,
    })
    expect(backwards.error).toContain('только продлить')
  })

  it('добавление участников до 30 без правки кода, id custom-01…', () => {
    let state = baseState()
    expect(state.participants).toHaveLength(12)
    for (let i = 1; i <= 18; i += 1) {
      state = apply(as(state, state.hostId), { type: 'ADD_PARTICIPANT', name: `Новичок ${i}` })
    }
    expect(state.participants).toHaveLength(30)
    expect(state.participants[12]?.id).toBe('custom-01')
    expect(state.participants[29]?.id).toBe('custom-18')
    expect(state.participants[12]?.status).toBe('ACTIVE')

    const over = tryReduce(as(state, state.hostId), {
      type: 'ADD_PARTICIPANT',
      name: 'Тридцать первый',
    })
    expect(over.error).toContain('лимит')
    expect(over.state.participants).toHaveLength(30)

    // демо-переключатель персон не ограничен лимитом ростера
    const switched = apply(state, { type: 'SET_ACTOR', actorId: 'custom-01' })
    expect(switched.actorId).toBe('custom-01')

    const duplicate = tryReduce(as(baseState(), 'anya'), {
      type: 'ADD_PARTICIPANT',
      name: ' аня ',
    })
    expect(duplicate.error).toContain('уже есть')
  })

  it('отмена пиццы пересчитывает живые суммы и пишет изменения в лог', () => {
    let state = baseState()
    for (let i = 0; i < 3; i += 1) {
      if (i > 0) {
        const added = addPizza(state, 'margherita', 'margherita')
        state = added.state
      }
      const pizzaId = state.gathering.pizzas[i]?.id
      if (!pizzaId) throw new Error('no pizza')
      state = claim(state, 'anya', pizzaId, [0, 1])
      state = claim(state, 'borya', pizzaId, [2, 3])
      state = claim(state, 'vera', pizzaId, [4, 5])
    }
    expect(money(state).discountPercent).toBe(5)
    const before = money(state).persons.anya?.exactKopecks
    const logCountBefore = state.gathering.log.length
    state = apply(as(state, state.hostId), { type: 'CANCEL_PIZZA', pizzaId: 'p03' })
    const after = money(state)
    expect(after.discountPercent).toBe(0)
    expect(after.persons.anya?.exactKopecks).not.toBe(before)
    expectMoneyInvariants(after)
    const cancelLog = state.gathering.log[logCountBefore]
    expect(cancelLog?.kind).toBe('host')
    expect(cancelLog?.changes?.some((change) => change.personId === 'anya')).toBe(true)
  })
})

export function cloneForTamper(state: AppState): AppState {
  return structuredClone(state)
}
