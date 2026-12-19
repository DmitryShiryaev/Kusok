import {
  assertInvariants,
  calculateMoney,
  createInitialState,
  reduce,
  type AppEvent,
  type AppState,
  type MoneyBreakdown,
  type ReduceResult,
} from '../src/core'
import { PEOPLE } from '../src/data'

export const NOW = 1_700_000_000_000

export function baseState(now = NOW): AppState {
  const state = createInitialState(PEOPLE, now)
  assertInvariants(state)
  return state
}

export function apply(state: AppState, event: AppEvent): AppState {
  const result = reduce(state, event)
  assertInvariants(result.state)
  if (result.error) {
    throw new Error(`Unexpected reducer error for ${event.type}: ${result.error}`)
  }
  return result.state
}

export function tryReduce(state: AppState, event: AppEvent): ReduceResult {
  const result = reduce(state, event)
  assertInvariants(result.state)
  return result
}

export function as(state: AppState, actorId: string): AppState {
  return apply(state, { type: 'SET_ACTOR', actorId })
}

/** Участник берёт count кусков вкуса из меню; доска генерируется автоматически. */
export function claimSlices(
  state: AppState,
  actorId: string,
  flavor: string,
  count = 1,
): AppState {
  let next = as(state, actorId)
  for (let i = 0; i < count; i += 1) {
    next = apply(next, { type: 'CLAIM_FLAVOR_SLICE', flavor })
  }
  return next
}

export function releaseClaim(state: AppState, actorId: string, claimId: string): AppState {
  return apply(as(state, actorId), { type: 'RELEASE_CLAIM', claimId })
}

export function releaseSlice(
  state: AppState,
  actorId: string,
  pizzaId: string,
  sliceIndex: number,
): AppState {
  const pizza = state.gathering.pizzas.find((item) => item.id === pizzaId)
  const claimId = pizza?.slices[sliceIndex]?.claimId
  if (!claimId) throw new Error(`No claim at ${pizzaId}:${sliceIndex}`)
  return releaseClaim(state, actorId, claimId)
}

export function setFallback(
  state: AppState,
  actorId: string,
  fromFlavor: string | null,
  toFlavor?: string | null,
): AppState {
  return apply(as(state, actorId), {
    type: 'SET_FALLBACK',
    fromFlavor,
    toFlavor,
  })
}

export function closeEarly(state: AppState): AppState {
  return apply(as(state, state.hostId), { type: 'CLOSE_EARLY' })
}

export function money(state: AppState): MoneyBreakdown {
  if (state.gathering.result) return state.gathering.result.money
  return calculateMoney(state)
}

export function expectMoneyInvariants(moneyValue: MoneyBreakdown): void {
  const sumExact = Object.values(moneyValue.persons).reduce(
    (sum, person) => sum + person.exactKopecks,
    0,
  )
  const sumPayable = Object.values(moneyValue.persons).reduce(
    (sum, person) => sum + person.payableKopecks,
    0,
  )
  const sumContribution = Object.values(moneyValue.persons).reduce(
    (sum, person) => sum + person.contributionKopecks,
    0,
  )
  const sumCharges = Object.values(moneyValue.pizzas).reduce(
    (sum, pizza) =>
      sum + pizza.sliceCharges.reduce((inner, charge) => inner + charge.chargedKopecks, 0),
    0,
  )
  if (sumExact !== moneyValue.invoiceKopecks) {
    throw new Error(`Σ exact ${sumExact} != invoice ${moneyValue.invoiceKopecks}`)
  }
  if (sumPayable !== moneyValue.invoiceKopecks + moneyValue.bankContributionKopecks) {
    throw new Error(
      `Σ payable ${sumPayable} != invoice ${moneyValue.invoiceKopecks} + bank ${moneyValue.bankContributionKopecks}`,
    )
  }
  if (sumContribution !== moneyValue.bankContributionKopecks) {
    throw new Error(
      `Σ contribution ${sumContribution} != bank ${moneyValue.bankContributionKopecks}`,
    )
  }
  if (moneyValue.bankContributionKopecks < 0) {
    throw new Error('bank contribution must be >= 0')
  }
  if (sumCharges !== moneyValue.pizzasAfterDiscountKopecks) {
    throw new Error(
      `slice charges ${sumCharges} != pizzas after discount ${moneyValue.pizzasAfterDiscountKopecks}`,
    )
  }
  if (moneyValue.sumPayableKopecks !== sumPayable) {
    throw new Error('sumPayableKopecks mismatch')
  }
}
