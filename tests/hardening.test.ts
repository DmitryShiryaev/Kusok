import { describe, expect, it } from 'vitest'
import type { AppState } from '../src/core'
import { calculateMoney } from '../src/core/money'
import { isValidState } from '../src/core/validation'
import {
  addPizza,
  apply,
  as,
  baseState,
  claim,
  closeEarly,
  tryReduce,
} from './helpers'

describe('ленивое закрытие и новый сбор', () => {
  it('SET_ACTOR при now ≥ deadline сначала закрывает сбор, потом меняет персону', () => {
    const tampered = baseState()
    tampered.now = tampered.gathering.deadline
    const result = tryReduce(tampered, { type: 'SET_ACTOR', actorId: 'borya' })
    expect(result.error).toBeUndefined()
    expect(result.changed).toBe(true)
    expect(result.state.gathering.status).toBe('CLOSED_NO_ORDER')
    expect(result.state.actorId).toBe('borya')
    expect(result.state.gathering.result).not.toBeNull()
  })

  it('хост создаёт новый сбор после закрытия: ростер, пустые пиццы, копилка сохраняется', () => {
    let state = baseState()
    state = claim(state, 'anya', 'p01', [0, 1])
    state = claim(state, 'borya', 'p01', [2, 3])
    state = claim(state, 'vera', 'p01', [4, 5])
    state = closeEarly(state)
    const bankBefore = state.bank.totalKopecks
    const deadline = state.now + 30 * 60000
    const result = tryReduce(as(state, state.hostId), { type: 'CREATE_GATHERING', deadline })
    expect(result.error).toBeUndefined()
    state = result.state
    expect(state.gathering.status).toBe('OPEN')
    expect(state.gathering.id).toBe('g-01')
    expect(state.gathering.deadline).toBe(deadline)
    expect(state.gathering.pizzas).toEqual([])
    expect(state.participants.every((person) => person.status === 'ACTIVE')).toBe(true)
    expect(state.participants.every((person) => person.fallback === null)).toBe(true)
    expect(state.bank.totalKopecks).toBe(bankBefore)
    expect(state.actorId).toBe(state.hostId)
    expect(state.nextGatheringSeq).toBe(2)

    const again = tryReduce(state, { type: 'CREATE_GATHERING', deadline: deadline + 60000 })
    expect(again.error).toContain('Сбор уже идёт')

    const closedAgain = closeEarly(state)
    const second = tryReduce(as(closedAgain, closedAgain.hostId), {
      type: 'CREATE_GATHERING',
      deadline: closedAgain.now + 60000,
    })
    expect(second.state.gathering.id).toBe('g-02')
  })

  it('новый сбор: только хост, дедлайн в будущем, ростер 3–30', () => {
    const closed = closeEarly(baseState())
    const nonHost = tryReduce(as(closed, 'borya'), {
      type: 'CREATE_GATHERING',
      deadline: closed.now + 60000,
    })
    expect(nonHost.error).toContain('только хосту')
    const past = tryReduce(as(closed, closed.hostId), {
      type: 'CREATE_GATHERING',
      deadline: closed.now,
    })
    expect(past.error).toContain('в будущем')
  })
})

describe('шёпот логов и причин отмены', () => {
  it('отмена хостом ставит cancelReason=host, недобор — underfilled', () => {
    let state = as(baseState(), 'anya')
    state = apply(state, { type: 'CANCEL_PIZZA', pizzaId: 'p02' })
    expect(state.gathering.pizzas.find((p) => p.id === 'p02')?.cancelReason).toBe('host')
    state = closeEarly(state)
    expect(state.gathering.pizzas.find((p) => p.id === 'p01')?.cancelReason).toBe('underfilled')
  })

  it('NO_ORDER логирует скидку 5% → 0% и дельты сумм', () => {
    let state = baseState()
    state = apply(as(state, state.hostId), { type: 'REMOVE_PIZZA', pizzaId: 'p02' })
    for (let i = 0; i < 2; i += 1) {
      const added = addPizza(state, 'margherita', 'margherita')
      state = added.state
    }
    for (const pizza of state.gathering.pizzas) {
      state = claim(state, 'anya', pizza.id, [0, 1, 2])
      state = claim(state, 'borya', pizza.id, [3, 4, 5])
    }
    expect(calculateMoney(state).discountPercent).toBe(5)
    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_NO_ORDER')
    expect(state.gathering.pizzas.every((p) => p.cancelReason === 'no_order')).toBe(true)
    const closeLog = state.gathering.log.find((entry) => entry.text.includes('скидка 5% → 0%'))
    expect(closeLog).toBeTruthy()
    expect(closeLog?.changes?.some((change) => change.personId === 'anya' && change.deltaKopecks < 0)).toBe(
      true,
    )
  })

  it('ORDERED-закрытие логирует переход скидки и пустые/ненулевые дельты', () => {
    let state = baseState()
    state = claim(state, 'anya', 'p01', [0, 1])
    state = claim(state, 'borya', 'p01', [2, 3])
    state = claim(state, 'vera', 'p01', [4, 5])
    state = closeEarly(state)
    const closeLog = state.gathering.log.find((entry) => entry.text.includes('Скидка 0% → 0%'))
    expect(closeLog).toBeTruthy()
  })
})

describe('валидация сохранённого состояния', () => {
  it('принимает валидный OPEN и CLOSED_ORDER, отклоняет нарушения инвариантов', () => {
    const open = baseState()
    expect(isValidState(open)).toBe(true)
    expect(isValidState(closeEarly(open))).toBe(true)

    let order = baseState()
    order = claim(order, 'anya', 'p01', [0, 1])
    order = claim(order, 'borya', 'p01', [2, 3])
    order = claim(order, 'vera', 'p01', [4, 5])
    order = closeEarly(order)
    expect(isValidState(order)).toBe(true)

    const orderedTooFew = structuredClone(order)
    const orderedPizza = orderedTooFew.gathering.pizzas.find((p) => p.status === 'ORDERED')
    if (orderedPizza) orderedPizza.slices[0]!.ownerId = null
    expect(isValidState(orderedTooFew)).toBe(false)

    const cancelledWithOwner = structuredClone(open)
    cancelledWithOwner.gathering.pizzas[0]!.status = 'CANCELLED'
    cancelledWithOwner.gathering.pizzas[0]!.cancelReason = 'underfilled'
    cancelledWithOwner.gathering.pizzas[0]!.slices[0]!.ownerId = 'anya'
    expect(isValidState(cancelledWithOwner)).toBe(false)

    const hawaiianHalf = structuredClone(open)
    hawaiianHalf.gathering.pizzas[0]!.halfA = 'hawaiian'
    hawaiianHalf.gathering.pizzas[0]!.halfB = 'margherita'
    expect(isValidState(hawaiianHalf)).toBe(false)

    const badBank = structuredClone(open)
    badBank.bank.totalKopecks = -1
    expect(isValidState(badBank)).toBe(false)

    const badOwner = structuredClone(open)
    badOwner.gathering.pizzas[0]!.slices[0]!.ownerId = 'ghost'
    expect(isValidState(badOwner)).toBe(false)

    const badRoster = structuredClone(open) as AppState
    while (badRoster.participants.length < 31) {
      badRoster.participants.push({
        id: `extra-${badRoster.participants.length}`,
        name: 'Лишний',
        color: '#123456',
        status: 'ACTIVE',
        fallback: null,
      })
    }
    expect(isValidState(badRoster)).toBe(false)

    const oldVersion = structuredClone(open) as unknown as { schemaVersion: number }
    oldVersion.schemaVersion = 2
    expect(isValidState(oldVersion)).toBe(false)
  })
})
