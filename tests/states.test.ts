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
  releaseClaim,
  releaseSlice,
  setFallback,
  tryReduce,
} from './helpers'

describe('каноническая доска: базовые переходы', () => {
  it('несколько заявок одного вкуса: половина 4 + остаток, пустая вторая половина', () => {
    let state = as(baseState(), 'borya')
    state = apply(state, { type: 'CLAIM_FLAVOR_SLICE', flavor: 'pepperoni' })
    expect(state.gathering.pizzas).toHaveLength(1)
    const p01 = state.gathering.pizzas[0]!
    expect(p01.halfA).toBe('pepperoni')
    expect(p01.halfB).toBeNull()
    expect(occupiedCount(p01)).toBe(1)
    state = claimSlices(state, 'borya', 'pepperoni', 3)
    expect(occupiedCount(state.gathering.pizzas[0]!)).toBe(4)
    state = claimSlices(state, 'borya', 'pepperoni', 1)
    // 5-й кусок: остаток 1 — отдельная одиночная половина, обе <6
    expect(state.gathering.pizzas).toHaveLength(2)
    expect(state.gathering.pizzas.every((p) => p.halfB === null)).toBe(true)
  })

  it('освобождение заявки пересобирает доску; последняя заявка убирает пиццы', () => {
    let state = claimSlices(baseState(), 'borya', 'margherita', 1)
    const claim = state.gathering.claims[0]!
    state = releaseClaim(state, 'borya', claim.id)
    expect(state.gathering.pizzas).toHaveLength(0)
    expect(state.gathering.claims).toHaveLength(0)
    expect(state.gathering.firstClaimAt.margherita).toBeUndefined()

    state = claimSlices(baseState(), 'anya', 'margherita', 4)
    const claim4 = state.gathering.claims[0]!
    state = releaseClaim(state, 'anya', claim4.id)
    expect(state.gathering.pizzas).toHaveLength(1)
    expect(occupiedCount(state.gathering.pizzas[0]!)).toBe(3)
    // helper по месту находит claimId и освобождает
    const sliceIndex = state.gathering.pizzas[0]!.slices.findIndex(
      (slice) => slice.ownerId === 'anya',
    )
    state = releaseSlice(state, 'anya', 'p01', sliceIndex)
    expect(occupiedCount(state.gathering.pizzas[0]!)).toBe(2)
  })

  it('release чужой/несуществующей заявки отклонён', () => {
    const state = claimSlices(baseState(), 'anya', 'margherita', 1)
    const claim = state.gathering.claims[0]!
    const foreign = tryReduce(as(state, 'borya'), {
      type: 'RELEASE_CLAIM',
      claimId: claim.id,
    })
    expect(foreign.error).toContain('чужой')
    const missing = tryReduce(as(state, 'anya'), {
      type: 'RELEASE_CLAIM',
      claimId: 'nope',
    })
    expect(missing.error).toContain('не найдена')
  })
})

describe('кусок и гонка', () => {
  it('двое берут один вкус: заявки не теряются, владельцы не дублируются', () => {
    let state = claimSlices(baseState(), 'anya', 'margherita', 7)
    state = as(state, 'borya')
    state = apply(state, { type: 'CLAIM_FLAVOR_SLICE', flavor: 'margherita' })
    expect(state.gathering.claims).toHaveLength(8)
    expect(state.gathering.pizzas).toHaveLength(1)
    expect(occupiedCount(state.gathering.pizzas[0]!)).toBe(8)
    state = as(state, 'anya')
    state = apply(state, { type: 'CLAIM_FLAVOR_SLICE', flavor: 'margherita' })
    expect(state.gathering.claims).toHaveLength(9)
    expect(state.gathering.pizzas).toHaveLength(2)
    const owners = state.gathering.pizzas.flatMap((p) => p.slices.map((s) => s.ownerId))
    expect(owners.filter((owner) => owner === 'anya')).toHaveLength(8)
    expect(owners.filter((owner) => owner === 'borya')).toHaveLength(1)
    // все куски имеют уникальный claimId
    const claimIds = state.gathering.pizzas.flatMap((p) =>
      p.slices.map((s) => s.claimId).filter(Boolean),
    )
    expect(new Set(claimIds).size).toBe(9)
  })

  it('COMMON у ничьих кусков в заказе, выбор вкуса после закрытия отклонён', () => {
    let state = claimSlices(baseState(), 'anya', 'margherita', 2)
    state = claimSlices(state, 'borya', 'margherita', 2)
    state = claimSlices(state, 'vera', 'margherita', 2)
    state = closeEarly(state)
    const p01 = state.gathering.pizzas.find((pizza) => pizza.id === 'p01')
    expect(p01?.status).toBe('ORDERED')
    expect(occupiedCount(p01!)).toBe(6)
    const freeSlices = p01!.slices.filter((slice) => slice.ownerId === null)
    expect(freeSlices).toHaveLength(2)
    expect(freeSlices.every((slice) => sliceState(p01!, slice.index) === 'COMMON')).toBe(true)

    const attempt = tryReduce(as(state, 'anya'), {
      type: 'CLAIM_FLAVOR_SLICE',
      flavor: 'margherita',
    })
    expect(attempt.error).toBe('Сбор уже закрыт')
  })
})

describe('пицца: каноническая форма и отмена хостом', () => {
  it('гавайская создаётся только целиком (halfA=halfB)', () => {
    let state = claimSlices(baseState(), 'anya', 'hawaiian', 1)
    const p01 = state.gathering.pizzas[0]
    expect(p01?.halfA).toBe('hawaiian')
    expect(p01?.halfB).toBe('hawaiian')
    // ручной правки вкусов больше нет
    const edit = tryReduce(as(state, state.hostId), {
      type: 'SET_PIZZA_FLAVORS',
      pizzaId: 'p01',
      halfA: 'margherita',
      halfB: 'margherita',
    } as never)
    expect(edit.error).toBe('Неизвестное событие')
    state = releaseClaim(state, 'anya', state.gathering.claims[0]!.id)
    expect(state.gathering.pizzas).toHaveLength(0)
  })

  it('отмена активной пиццы хостом удаляет её заявки, доска пересобирается', () => {
    let state = claimSlices(baseState(), 'anya', 'margherita', 8) // p01 whole M8
    state = claimSlices(state, 'borya', 'pepperoni', 4) // p02 single P4
    expect(state.gathering.pizzas).toHaveLength(2)
    const p02 = state.gathering.pizzas.find((p) => p.id === 'p02')!
    expect(p02.halfA).toBe('pepperoni')
    state = as(state, state.hostId)
    state = apply(state, { type: 'CANCEL_PIZZA', pizzaId: 'p02' })
    expect(state.gathering.claims.every((claim) => claim.flavor !== 'pepperoni')).toBe(true)
    expect(state.gathering.pizzas).toHaveLength(1)
    expect(state.gathering.pizzas[0]?.halfA).toBe('margherita')
    expect(state.gathering.pizzas[0]?.halfB).toBe('margherita')
    expect(state.gathering.log.some((entry) => entry.kind === 'host')).toBe(true)
  })

  it('удаление REMOVE_PIZZA из событий: отменённых открытых пицц на доске нет', () => {
    const state = claimSlices(baseState(), 'anya', 'margherita', 1)
    const result = tryReduce(as(state, state.hostId), {
      type: 'REMOVE_PIZZA',
      pizzaId: 'p01',
    } as never)
    expect(result.error).toBe('Неизвестное событие')
  })

  it('release и leave пересобирают каноническую доску и пишут перемещения', () => {
    // P4 + M4: две половины спарены; уход anya (4 заявки M) убирает M-половину
    let state = claimSlices(baseState(), 'anya', 'margherita', 4)
    state = claimSlices(state, 'borya', 'pepperoni', 4)
    expect(state.gathering.pizzas).toHaveLength(1)
    expect(occupiedCount(state.gathering.pizzas[0]!)).toBe(8)
    state = as(state, 'anya')
    state = apply(state, { type: 'LEAVE' })
    expect(state.gathering.claims.every((claim) => claim.ownerId !== 'anya')).toBe(true)
    expect(state.gathering.pizzas).toHaveLength(1)
    expect(state.gathering.pizzas[0]?.halfA).toBe('pepperoni')
    expect(state.gathering.pizzas[0]?.halfB).toBeNull()
    expect(occupiedCount(state.gathering.pizzas[0]!)).toBe(4)
  })
})

describe('участник: уход, возврат, фолбэк', () => {
  it('уход до закрытия освобождает заявки и стирает фолбэк; возврат не восстанавливает', () => {
    let state = claimSlices(baseState(), 'borya', 'pepperoni', 3)
    state = setFallback(state, 'borya', 'mushroom', 'margherita')
    state = as(state, 'borya')
    state = apply(state, { type: 'LEAVE' })
    const borya = state.participants.find((p) => p.id === 'borya')
    expect(borya?.status).toBe('LEFT')
    expect(borya?.fallback).toBeNull()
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
    expect(
      state.gathering.pizzas.some((pizza) =>
        pizza.slices.some((slice) => slice.ownerId === 'borya'),
      ),
    ).toBe(true)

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
    const logs = state.gathering.log.slice(logCountBefore)
    const cancelLog = logs.find((entry) => entry.kind === 'host')
    expect(cancelLog).toBeTruthy()
    expect(cancelLog?.changes?.some((change) => change.personId === 'anya')).toBe(true)
  })
})
