import { describe, expect, it } from 'vitest'
import { occupiedCount, sliceState } from '../src/core'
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
  tryReduce,
} from './helpers'

describe('автогенерация доски из выбранных кусков', () => {
  it('участник выбирает вкус: подходящая пицца или новая; 9-й кусок создаёт ещё одну', () => {
    let state = as(baseState(), 'borya')
    state = apply(state, { type: 'CLAIM_FLAVOR_SLICE', flavor: 'pepperoni' })
    expect(state.gathering.pizzas).toHaveLength(1)
    const p01 = state.gathering.pizzas[0]!
    expect(p01.id).toBe('p01')
    expect(p01.halfA).toBe('pepperoni')
    expect(p01.halfB).toBe('pepperoni')
    expect(p01.slices[0]?.ownerId).toBe('borya')

    // второй кусок того же вкуса попадает в ту же подходящую пиццу
    state = apply(state, { type: 'CLAIM_FLAVOR_SLICE', flavor: 'pepperoni' })
    expect(state.gathering.pizzas).toHaveLength(1)
    expect(state.gathering.pizzas[0]?.slices[1]?.ownerId).toBe('borya')

    // другой вкус создаёт свою пиццу
    state = as(state, 'anya')
    state = apply(state, { type: 'CLAIM_FLAVOR_SLICE', flavor: 'margherita' })
    expect(state.gathering.pizzas.map((p) => p.id)).toEqual(['p01', 'p02'])
    expect(state.gathering.pizzas[1]?.halfA).toBe('margherita')

    // добираем пепперони до 8 кусков, 9-й создаёт ещё одну пиццу
    state = claimSlices(state, 'anya', 'pepperoni', 6) // в p01 стало 8/8
    expect(occupiedCount(state.gathering.pizzas[0]!)).toBe(8)
    state = claimSlices(state, 'anya', 'pepperoni', 1)
    expect(state.gathering.pizzas.map((p) => p.id)).toEqual(['p01', 'p02', 'p03'])
    expect(state.gathering.pizzas[2]?.halfA).toBe('pepperoni')
    expect(state.gathering.pizzas[2]?.slices[0]?.ownerId).toBe('anya')
  })

  it('освобождение последнего куска убирает пустую пиццу с доски', () => {
    let state = claimSlices(baseState(), 'borya', 'margherita', 1)
    expect(state.gathering.pizzas).toHaveLength(1)
    state = releaseSlice(state, 'borya', 'p01', 0)
    expect(state.gathering.pizzas).toHaveLength(0)
  })

  it('смешанная пицца: вкус занимает свободную половину, при переполнении — новая пицца', () => {
    let state = claimSlices(baseState(), 'anya', 'margherita', 1)
    state = apply(as(state, state.hostId), {
      type: 'SET_PIZZA_FLAVORS',
      pizzaId: 'p01',
      halfA: 'four_cheese',
      halfB: 'margherita',
    })
    state = claimSlices(state, 'borya', 'four_cheese', 4)
    expect(state.gathering.pizzas).toHaveLength(1)
    expect(state.gathering.pizzas[0]?.slices.filter((slice) => slice.ownerId === 'borya')).toHaveLength(4)
    // половина «Четыре сыра» заполнена (4/4) — 5-й кусок создаёт новую пиццу
    state = claimSlices(state, 'borya', 'four_cheese', 1)
    expect(state.gathering.pizzas).toHaveLength(2)
    expect(state.gathering.pizzas[1]?.id).toBe('p02')
    expect(state.gathering.pizzas[1]?.halfA).toBe('four_cheese')
  })
})

describe('кусок и гонка', () => {
  it('двое берут один вкус: куски не дублируются, последний свободный — первому, второму новая пицца', () => {
    let state = claimSlices(baseState(), 'anya', 'margherita', 7) // p01: 7/8
    state = as(state, 'borya')
    state = apply(state, { type: 'CLAIM_FLAVOR_SLICE', flavor: 'margherita' }) // 8-й кусок p01
    expect(state.gathering.pizzas[0]?.slices[7]?.ownerId).toBe('borya')
    state = as(state, 'anya')
    state = apply(state, { type: 'CLAIM_FLAVOR_SLICE', flavor: 'margherita' })
    expect(state.gathering.pizzas).toHaveLength(2)
    expect(state.gathering.pizzas[1]?.slices[0]?.ownerId).toBe('anya')
    const owners = state.gathering.pizzas.flatMap((p) => p.slices.map((s) => s.ownerId))
    expect(owners.filter((owner) => owner === 'anya')).toHaveLength(8)
    expect(owners.filter((owner) => owner === 'borya')).toHaveLength(1)

    const ownRelease = tryReduce(as(state, 'borya'), {
      type: 'RELEASE_SLICE',
      pizzaId: 'p01',
      sliceIndex: 7,
    })
    expect(ownRelease.error).toBeUndefined()
    const foreign = tryReduce(state, {
      type: 'RELEASE_SLICE',
      pizzaId: 'p01',
      sliceIndex: 7,
    })
    expect(foreign.error).toContain('чужой')
  })

  it('COMMON у ничьих кусков в заказе, выбор вкуса после закрытия отклонён', () => {
    let state = claimSlices(baseState(), 'anya', 'margherita', 2)
    state = claimSlices(state, 'borya', 'margherita', 2)
    state = claimSlices(state, 'vera', 'margherita', 2)
    state = closeEarly(state)
    const p01 = state.gathering.pizzas.find((pizza) => pizza.id === 'p01')
    expect(p01?.status).toBe('ORDERED')
    expect(sliceState(p01!, 0)).toBe('ORDERED')
    expect(sliceState(p01!, 6)).toBe('COMMON')
    expect(sliceState(p01!, 7)).toBe('COMMON')
    expect(occupiedCount(p01!)).toBe(6)

    const attempt = tryReduce(as(state, 'anya'), {
      type: 'CLAIM_FLAVOR_SLICE',
      flavor: 'margherita',
    })
    expect(attempt.error).toBe('Сбор уже закрыт')
    expect(attempt.state.gathering.pizzas.find((pizza) => pizza.id === 'p01')?.slices[6]?.ownerId).toBeNull()
  })
})

describe('пицца: вкусы, половины, отмена', () => {
  it('гавайская создаётся только целиком и не редактируется с кусками', () => {
    let state = claimSlices(baseState(), 'anya', 'hawaiian', 1)
    const p01 = state.gathering.pizzas[0]
    expect(p01?.halfA).toBe('hawaiian')
    expect(p01?.halfB).toBe('hawaiian')

    const changeOccupied = tryReduce(as(state, state.hostId), {
      type: 'SET_PIZZA_FLAVORS',
      pizzaId: 'p01',
      halfA: 'margherita',
      halfB: 'margherita',
    })
    expect(changeOccupied.error).toContain('только пока пицца пуста')

    const margState = claimSlices(baseState(), 'anya', 'margherita', 1)
    const hawaiianHalf = tryReduce(as(margState, margState.hostId), {
      type: 'SET_PIZZA_FLAVORS',
      pizzaId: 'p01',
      halfA: 'hawaiian',
      halfB: 'margherita',
    })
    expect(hawaiianHalf.error).toContain('Гавайская только целиком')

    // освободили единственный кусок — пицца ушла с доски
    state = releaseSlice(state, 'anya', 'p01', 0)
    expect(state.gathering.pizzas).toHaveLength(0)
  })

  it('занятая половина заблокирована, пустая редактируется', () => {
    let state = claimSlices(baseState(), 'anya', 'margherita', 1) // p01: slice 0 — правая половина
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

  it('отмена занятой пиццы освобождает куски; новый выбор вкуса создаёт новую пиццу', () => {
    let state = claimSlices(baseState(), 'anya', 'margherita', 2)
    state = as(state, state.hostId)
    state = apply(state, { type: 'CANCEL_PIZZA', pizzaId: 'p01' })
    const p01 = state.gathering.pizzas.find((p) => p.id === 'p01')
    expect(p01?.status).toBe('CANCELLED')
    expect(p01?.slices.every((slice) => slice.ownerId === null)).toBe(true)
    state = as(state, 'anya')
    state = apply(state, { type: 'CLAIM_FLAVOR_SLICE', flavor: 'margherita' })
    expect(state.gathering.pizzas.map((p) => p.id)).toEqual(['p01', 'p02'])
    expect(state.gathering.pizzas[1]?.status).toBe('ACTIVE')
    expect(state.gathering.pizzas[1]?.slices[0]?.ownerId).toBe('anya')
  })

  it('убирать можно только отменённую пиццу', () => {
    let state = claimSlices(baseState(), 'anya', 'margherita', 1)
    const blocked = tryReduce(as(state, state.hostId), { type: 'REMOVE_PIZZA', pizzaId: 'p01' })
    expect(blocked.error).toContain('только отменённую')

    state = as(state, state.hostId)
    state = apply(state, { type: 'CANCEL_PIZZA', pizzaId: 'p01' })
    state = apply(state, { type: 'REMOVE_PIZZA', pizzaId: 'p01' })
    expect(state.gathering.pizzas).toHaveLength(0)
  })
})

describe('участник: уход, возврат, фолбэк', () => {
  it('уход до закрытия освобождает куски и стирает фолбэк; возврат не восстанавливает', () => {
    let state = claimSlices(baseState(), 'borya', 'pepperoni', 3)
    state = setFallback(state, 'borya', 'mushroom', 'margherita')
    state = as(state, 'borya')
    state = apply(state, { type: 'LEAVE' })
    const borya = state.participants.find((p) => p.id === 'borya')
    expect(borya?.status).toBe('LEFT')
    expect(borya?.fallback).toBeNull()
    // пустая пицца ушла с доски
    expect(state.gathering.pizzas).toHaveLength(0)
    const claimWhileLeft = tryReduce(state, { type: 'CLAIM_FLAVOR_SLICE', flavor: 'pepperoni' })
    expect(claimWhileLeft.error).toContain('вернитесь в сбор')

    state = apply(state, { type: 'REJOIN' })
    expect(state.participants.find((p) => p.id === 'borya')?.status).toBe('ACTIVE')
    expect(state.participants.find((p) => p.id === 'borya')?.fallback).toBeNull()
    expect(state.gathering.pizzas).toHaveLength(0)
  })

  it('уход после закрытия: долг заморожен, возврат read-only', () => {
    let state = claimSlices(baseState(), 'anya', 'margherita', 2)
    state = claimSlices(state, 'borya', 'margherita', 2)
    state = claimSlices(state, 'vera', 'margherita', 2)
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
    const attempt = tryReduce(state, { type: 'CLAIM_FLAVOR_SLICE', flavor: 'margherita' })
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
  it('участник может взять вкус сам, а хост-действия только у хоста', () => {
    let state = as(baseState(), 'borya')
    const claimed = tryReduce(state, { type: 'CLAIM_FLAVOR_SLICE', flavor: 'pepperoni' })
    expect(claimed.error).toBeUndefined()
    state = claimed.state
    expect(state.gathering.pizzas).toHaveLength(1)

    for (const event of [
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
    const eaters = ['anya', 'borya', 'vera']
    for (let i = 0; i < 22; i += 1) {
      state = claimSlices(state, eaters[i % eaters.length]!, 'margherita', 1)
    }
    expect(state.gathering.pizzas).toHaveLength(3)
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
