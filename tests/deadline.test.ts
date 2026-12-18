import { describe, expect, it } from 'vitest'
import { calculateMoney } from '../src/core/money'
import { apply, as, baseState, claimSlices, tryReduce } from './helpers'
import type { AppState } from '../src/core'

function readyOrderState(): AppState {
  let state = baseState()
  state = claimSlices(state, 'anya', 'margherita', 2)
  state = claimSlices(state, 'borya', 'margherita', 2)
  state = claimSlices(state, 'vera', 'margherita', 2)
  return state
}

describe('время и дедлайн', () => {
  it('перемотка за дедлайн закрывает сбор, назад после closed нельзя', () => {
    let state = readyOrderState()
    const deadline = state.gathering.deadline
    const closed = tryReduce(state, { type: 'SET_TIME', to: deadline + 60000 })
    expect(closed.error).toBeUndefined()
    state = closed.state
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.closeReason).toBe('deadline')
    expect(state.gathering.closedAt).toBe(deadline + 60000)
    expect(state.gathering.result?.money.bankContributionKopecks).toBe(100)
    expect(state.bank.totalKopecks).toBe(100)

    const back = tryReduce(state, { type: 'SET_TIME', to: deadline - 1 })
    expect(back.error).toContain('назад после закрытия')
    expect(back.state.now).toBe(deadline + 60000)
    expect(back.state.gathering.status).toBe('CLOSED_ORDER')

    const forward = tryReduce(state, { type: 'SET_TIME', to: deadline + 120000 })
    expect(forward.error).toBeUndefined()
    expect(forward.state.now).toBe(deadline + 120000)
    expect(forward.state.bank.totalKopecks).toBe(100)

    const closeAgain = tryReduce(as(forward.state, forward.state.hostId), { type: 'CLOSE_EARLY' })
    expect(closeAgain.error).toBe('Сбор уже закрыт')
    expect(closeAgain.state.bank.totalKopecks).toBe(100)
    expect(closeAgain.state.bank.contributions).toHaveLength(1)
  })

  it('пока open перемотка назад свободна', () => {
    let state = baseState()
    const start = state.now
    const back = tryReduce(state, { type: 'SET_TIME', to: start - 300000 })
    expect(back.error).toBeUndefined()
    expect(back.state.now).toBe(start - 300000)
    expect(back.state.gathering.status).toBe('OPEN')
    state = back.state
    const toDeadline = tryReduce(state, { type: 'SET_TIME', to: state.gathering.deadline })
    expect(toDeadline.state.gathering.status).toBe('CLOSED_NO_ORDER')
    expect(toDeadline.state.gathering.closeReason).toBe('deadline')
  })

  it('ленивое закрытие: действие при now ≥ deadline сначала закрывает, потом отклоняет', () => {
    const base = readyOrderState()
    const tampered = structuredClone(base)
    tampered.now = tampered.gathering.deadline
    const result = tryReduce(as(tampered, 'anya'), {
      type: 'CLAIM_FLAVOR_SLICE',
      flavor: 'margherita',
    })
    expect(result.error).toBe('Сбор уже закрыт')
    expect(result.state.gathering.status).toBe('CLOSED_ORDER')
    expect(result.state.gathering.result).not.toBeNull()
    const p01 = result.state.gathering.pizzas.find((p) => p.id === 'p01')
    expect(p01?.slices.filter((slice) => slice.ownerId !== null)).toHaveLength(6)
    expect(result.state.gathering.claims).toHaveLength(6)
  })

  it('досрочное закрытие хостом: reason early, куски заморожены', () => {
    let state = readyOrderState()
    state = as(state, state.hostId)
    state = apply(state, { type: 'CLOSE_EARLY' })
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.closeReason).toBe('early')
    expect(state.gathering.closedAt).toBe(state.now)
    expect(state.gathering.pizzas.find((p) => p.id === 'p01')?.status).toBe('ORDERED')
  })

  it('продление дедлайна двигает момент закрытия только вперёд', () => {
    let state = readyOrderState()
    const oldDeadline = state.gathering.deadline
    state = apply(as(state, state.hostId), {
      type: 'EXTEND_DEADLINE',
      deadline: oldDeadline + 10 * 60000,
    })
    const notYet = tryReduce(state, { type: 'SET_TIME', to: oldDeadline })
    expect(notYet.error).toBeUndefined()
    expect(notYet.state.gathering.status).toBe('OPEN')
    const closed = tryReduce(notYet.state, { type: 'SET_TIME', to: oldDeadline + 10 * 60000 })
    expect(closed.state.gathering.status).toBe('CLOSED_ORDER')
  })

  it('пересчёт живой суммы на 6-м куске пишет изменения в лог', () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 2)
    state = claimSlices(state, 'borya', 'margherita', 2)
    expect(calculateMoney(state).invoiceKopecks).toBe(0)
    state = as(state, 'vera')
    state = apply(state, { type: 'CLAIM_FLAVOR_SLICE', flavor: 'margherita' })
    expect(calculateMoney(state).invoiceKopecks).toBe(0)
    state = apply(state, { type: 'CLAIM_FLAVOR_SLICE', flavor: 'margherita' })
    const live = calculateMoney(state)
    expect(live.invoiceKopecks).toBe(69000 + 29000)
    const lastLog = state.gathering.log[state.gathering.log.length - 1]
    expect(lastLog?.kind).toBe('claim')
    expect(lastLog?.changes?.map((change) => change.personId)).toEqual(['anya', 'borya', 'vera'])
    expect(lastLog?.changes?.every((change) => change.deltaKopecks > 0)).toBe(true)
  })
})
