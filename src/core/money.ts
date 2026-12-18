import {
  MENU,
  MIN_SLICES_TO_ORDER,
  baseSliceKopecks,
  compareIds,
  occupiedCount,
  pizzaTotalKopecks,
  sliceFlavorId,
  sliceId,
} from './menu'
import type {
  AppState,
  Menu,
  MoneyBreakdown,
  PersonBreakdown,
  PersonId,
  Pizza,
  PizzaMoneyInfo,
  PriceChange,
  SliceCharge,
} from './types'

export interface WeightedItem {
  id: string
  weight: number
}

/**
 * Делит целое total пропорционально weight методом наибольшего остатка.
 * Тай-брейк — по строковому id (код-поинт, без locale).
 */
export function allocateLargestRemainder(
  total: number,
  items: WeightedItem[],
): Record<string, number> {
  const result: Record<string, number> = {}
  for (const item of items) result[item.id] = 0
  if (items.length === 0 || total <= 0) return result

  const totalWeight = items.reduce((sum, item) => sum + item.weight, 0)
  if (totalWeight <= 0) return result

  const rows = items.map((item) => {
    const product = total * item.weight
    return {
      id: item.id,
      share: Math.floor(product / totalWeight),
      remainder: product % totalWeight,
    }
  })

  let left = total - rows.reduce((sum, row) => sum + row.share, 0)
  const order = [...rows].sort(
    (a, b) => b.remainder - a.remainder || compareIds(a.id, b.id),
  )
  let cursor = 0
  while (left > 0) {
    const row = order[cursor % order.length]
    if (row) row.share += 1
    left -= 1
    cursor += 1
  }

  for (const row of rows) result[row.id] = row.share
  return result
}

/** Скидка half-up до копейки. */
export function discountKopecks(subtotalKopecks: number, percent: number): number {
  if (percent <= 0 || subtotalKopecks <= 0) return 0
  return Math.floor((subtotalKopecks * percent + 50) / 100)
}

/** Вверх до целого рубля в копейках (целочисленно). */
export function ceilToRubleKopecks(kopecks: number): number {
  if (kopecks <= 0) return 0
  return Math.floor((kopecks + 99) / 100) * 100
}

export function discountPercentFor(pizzaCount: number, menu: Menu = MENU): number {
  let percent = 0
  for (const tier of menu.volume_discounts) {
    if (pizzaCount >= tier.from_pizzas) percent = Math.max(percent, tier.percent)
  }
  return percent
}

export function emptyMoneyBreakdown(): MoneyBreakdown {
  return {
    orderedPizzaIds: [],
    pizzas: {},
    subtotalKopecks: 0,
    discountPercent: 0,
    discountKopecks: 0,
    pizzasAfterDiscountKopecks: 0,
    deliveryTotalKopecks: 0,
    deliveryByPerson: {},
    invoiceKopecks: 0,
    eaters: [],
    persons: {},
    sumPayableKopecks: 0,
    bankContributionKopecks: 0,
  }
}

function emptyPerson(personId: PersonId): PersonBreakdown {
  return {
    personId,
    slices: [],
    pizzaKopecks: 0,
    deliveryKopecks: 0,
    exactKopecks: 0,
    payableKopecks: 0,
    contributionKopecks: 0,
    isEater: false,
  }
}

function selectedPizzas(state: AppState): Pizza[] {
  const { status, pizzas } = state.gathering
  if (status === 'OPEN') {
    return pizzas
      .filter((pizza) => pizza.status === 'ACTIVE' && occupiedCount(pizza) >= MIN_SLICES_TO_ORDER)
      .sort((a, b) => compareIds(a.id, b.id))
  }
  if (status === 'CLOSED_ORDER') {
    return pizzas
      .filter((pizza) => pizza.status === 'ORDERED')
      .sort((a, b) => compareIds(a.id, b.id))
  }
  return []
}

export function calculateMoney(state: AppState, menu: Menu = MENU): MoneyBreakdown {
  const selected = selectedPizzas(state)
  const persons = new Map<PersonId, PersonBreakdown>()
  for (const participant of state.participants) {
    persons.set(participant.id, emptyPerson(participant.id))
  }

  const subtotalKopecks = selected.reduce(
    (sum, pizza) => sum + pizzaTotalKopecks(pizza, menu),
    0,
  )
  const discountPercent = discountPercentFor(selected.length, menu)
  const discount = discountKopecks(subtotalKopecks, discountPercent)
  const afterDiscount = subtotalKopecks - discount

  const pizzaAllocation = allocateLargestRemainder(
    afterDiscount,
    selected.map((pizza) => ({ id: pizza.id, weight: pizzaTotalKopecks(pizza, menu) })),
  )

  const pizzas: Record<string, PizzaMoneyInfo> = {}

  for (const pizza of selected) {
    const pizzaTotal = pizzaTotalKopecks(pizza, menu)
    const discounted = pizzaAllocation[pizza.id] ?? 0
    const baseByFlavor: Record<string, number> = {}
    if (pizza.halfA) baseByFlavor[pizza.halfA] = baseSliceKopecks(pizza.halfA, menu)
    if (pizza.halfB) baseByFlavor[pizza.halfB] = baseSliceKopecks(pizza.halfB, menu)

    const rawCharges = pizza.slices
      .filter((slice) => slice.ownerId !== null && sliceFlavorId(pizza, slice.index) !== null)
      .map((slice) => {
        const flavorId = sliceFlavorId(pizza, slice.index) as string
        const base = baseSliceKopecks(flavorId, menu)
        return {
          sliceId: sliceId(pizza.id, slice.index),
          pizzaId: pizza.id,
          sliceIndex: slice.index,
          flavorId,
          baseKopecks: base,
          chargedKopecks: 0,
          ownerId: slice.ownerId as PersonId,
        }
      })
      .sort((a, b) => compareIds(a.sliceId, b.sliceId))

    const sliceAllocation = allocateLargestRemainder(
      discounted,
      rawCharges.map((charge) => ({ id: charge.sliceId, weight: charge.baseKopecks })),
    )

    const sliceCharges: SliceCharge[] = []
    for (const charge of rawCharges) {
      charge.chargedKopecks = sliceAllocation[charge.sliceId] ?? 0
      const person = persons.get(charge.ownerId) ?? emptyPerson(charge.ownerId)
      persons.set(charge.ownerId, person)
      person.slices.push({
        sliceId: charge.sliceId,
        pizzaId: charge.pizzaId,
        sliceIndex: charge.sliceIndex,
        flavorId: charge.flavorId,
        baseKopecks: charge.baseKopecks,
        chargedKopecks: charge.chargedKopecks,
      })
      person.pizzaKopecks += charge.chargedKopecks
      sliceCharges.push({
        sliceId: charge.sliceId,
        pizzaId: charge.pizzaId,
        sliceIndex: charge.sliceIndex,
        flavorId: charge.flavorId,
        baseKopecks: charge.baseKopecks,
        chargedKopecks: charge.chargedKopecks,
      })
    }

    pizzas[pizza.id] = {
      pizzaId: pizza.id,
      totalKopecks: pizzaTotal,
      discountedKopecks: discounted,
      occupied: rawCharges.length,
      baseSliceKopecks: baseByFlavor,
      sliceCharges: sliceCharges.sort((a, b) => a.sliceIndex - b.sliceIndex),
    }
  }

  const eaters = [...persons.values()]
    .filter((person) => person.slices.length > 0)
    .map((person) => person.personId)
    .sort(compareIds)

  for (const eaterId of eaters) {
    const person = persons.get(eaterId)
    if (person) person.isEater = true
  }

  const deliveryTotalKopecks = selected.length > 0 ? menu.delivery_fee * 100 : 0
  const deliveryAllocation = allocateLargestRemainder(
    deliveryTotalKopecks,
    eaters.map((id) => ({ id, weight: 1 })),
  )
  const deliveryByPerson: Record<PersonId, number> = {}
  for (const id of persons.keys()) {
    const share = deliveryAllocation[id] ?? 0
    deliveryByPerson[id] = share
    const person = persons.get(id)
    if (person) person.deliveryKopecks = share
  }

  let sumPayableKopecks = 0
  for (const person of persons.values()) {
    person.exactKopecks = person.pizzaKopecks + person.deliveryKopecks
    person.payableKopecks = ceilToRubleKopecks(person.exactKopecks)
    person.contributionKopecks = person.payableKopecks - person.exactKopecks
    sumPayableKopecks += person.payableKopecks
  }

  const invoiceKopecks = afterDiscount + deliveryTotalKopecks
  const bankContributionKopecks = sumPayableKopecks - invoiceKopecks

  const personsRecord: Record<PersonId, PersonBreakdown> = {}
  for (const [id, person] of persons) personsRecord[id] = person

  return {
    orderedPizzaIds: selected.map((pizza) => pizza.id),
    pizzas,
    subtotalKopecks,
    discountPercent,
    discountKopecks: discount,
    pizzasAfterDiscountKopecks: afterDiscount,
    deliveryTotalKopecks,
    deliveryByPerson,
    invoiceKopecks,
    eaters,
    persons: personsRecord,
    sumPayableKopecks,
    bankContributionKopecks,
  }
}

export function priceChanges(before: MoneyBreakdown, after: MoneyBreakdown): PriceChange[] {
  const ids = new Set([...Object.keys(before.persons), ...Object.keys(after.persons)])
  const changes: PriceChange[] = []
  for (const id of [...ids].sort(compareIds)) {
    const prev = before.persons[id]?.exactKopecks ?? 0
    const next = after.persons[id]?.exactKopecks ?? 0
    if (next !== prev) {
      changes.push({ personId: id, deltaKopecks: next - prev })
    }
  }
  return changes
}
