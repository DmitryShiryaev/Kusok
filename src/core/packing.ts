import { MENU, compareIds, getMenuPizza, sliceFlavorId } from './menu'
import type {
  AppState,
  Claim,
  FlavorId,
  Menu,
  Pizza,
  RepackMove,
  Slice,
} from './types'

export function makeClaimId(seq: number): string {
  return `c${String(seq).padStart(4, '0')}`
}

/** firstClaimAt = минимум claimedAt среди текущих заявок вкуса (D22). */
export function computeFirstClaimAt(claims: Claim[]): Record<FlavorId, number> {
  const result: Record<FlavorId, number> = {}
  for (const claim of claims) {
    const current = result[claim.flavor]
    if (current === undefined || claim.claimedAt < current) {
      result[claim.flavor] = claim.claimedAt
    }
  }
  return result
}

interface HalfUnit {
  flavor: FlavorId
  claims: Claim[]
  order: number
}

function buildSlices(leftClaims: Claim[], rightClaims: Claim[]): Slice[] {
  const slices: Slice[] = Array.from({ length: 8 }, (_, index) => ({
    index,
    ownerId: null,
    claimId: null,
  }))
  // Индексы 0..3 — правая половина (halfB), 4..7 — левая (halfA).
  rightClaims.slice(0, 4).forEach((claim, index) => {
    const slice = slices[index]
    if (!slice) return
    slice.ownerId = claim.ownerId
    slice.claimId = claim.id
  })
  leftClaims.slice(0, 4).forEach((claim, index) => {
    const slice = slices[4 + index]
    if (!slice) return
    slice.ownerId = claim.ownerId
    slice.claimId = claim.id
  })
  return slices
}

function createPizza(
  halfA: FlavorId | null,
  halfB: FlavorId | null,
  leftClaims: Claim[],
  rightClaims: Claim[],
): Pizza {
  return {
    id: '',
    halfA,
    halfB,
    status: 'ACTIVE',
    slices: buildSlices(leftClaims, rightClaims),
  }
}

/**
 * Каноническая упаковка спроса (D22): детерминированная, жадная.
 * Все ключи сортировки/ориентации/раскладки зафиксированы в docs/DECISIONS.md D22.
 */
export function packPizzas(
  claims: Claim[],
  firstClaimAt: Record<FlavorId, number>,
  menu: Menu = MENU,
): Pizza[] {
  const byFlavor = new Map<FlavorId, Claim[]>()
  for (const claim of claims) {
    if (!getMenuPizza(claim.flavor, menu)) continue
    const list = byFlavor.get(claim.flavor)
    if (list) list.push(claim)
    else byFlavor.set(claim.flavor, [claim])
  }

  const flavors = [...byFlavor.keys()]
  const priority = [...flavors].sort((a, b) => {
    const demandA = byFlavor.get(a)?.length ?? 0
    const demandB = byFlavor.get(b)?.length ?? 0
    if (demandA !== demandB) return demandB - demandA
    const timeA = firstClaimAt[a] ?? Number.POSITIVE_INFINITY
    const timeB = firstClaimAt[b] ?? Number.POSITIVE_INFINITY
    if (timeA !== timeB) return timeA - timeB
    return compareIds(a, b)
  })
  const rank = new Map<FlavorId, number>()
  priority.forEach((flavor, index) => rank.set(flavor, index))

  const sortedClaims = new Map<FlavorId, Claim[]>()
  for (const flavor of flavors) {
    const sorted = [...(byFlavor.get(flavor) ?? [])].sort(
      (a, b) => compareIds(a.ownerId, b.ownerId) || compareIds(a.id, b.id),
    )
    sortedClaims.set(flavor, sorted)
  }

  const isWholeOnly = (flavor: FlavorId): boolean =>
    getMenuPizza(flavor, menu)?.half_allowed === false

  const units: HalfUnit[] = []
  let unitOrder = 0
  for (const flavor of priority) {
    if (isWholeOnly(flavor)) continue
    const list = sortedClaims.get(flavor) ?? []
    let index = 0
    while (list.length - index >= 4) {
      units.push({
        flavor,
        claims: list.slice(index, index + 4),
        order: unitOrder,
      })
      unitOrder += 1
      index += 4
    }
    if (index < list.length) {
      units.push({
        flavor,
        claims: list.slice(index),
        order: unitOrder,
      })
      unitOrder += 1
    }
  }

  const pizzas: Pizza[] = []

  while (true) {
    let best: { i: number; j: number; sum: number; r1: number; r2: number } | null = null
    for (let i = 0; i < units.length; i += 1) {
      for (let j = i + 1; j < units.length; j += 1) {
        const unitI = units[i]
        const unitJ = units[j]
        if (!unitI || !unitJ) continue
        const sum = unitI.claims.length + unitJ.claims.length
        if (sum < 6) continue
        const rankI = rank.get(unitI.flavor) ?? Number.MAX_SAFE_INTEGER
        const rankJ = rank.get(unitJ.flavor) ?? Number.MAX_SAFE_INTEGER
        const r1 = Math.min(rankI, rankJ)
        const r2 = Math.max(rankI, rankJ)
        const better =
          !best ||
          sum > best.sum ||
          (sum === best.sum &&
            (r1 < best.r1 ||
              (r1 === best.r1 &&
                (r2 < best.r2 ||
                  (r2 === best.r2 &&
                    (i < best.i || (i === best.i && j < best.j)))))))
        if (better) best = { i, j, sum, r1, r2 }
      }
    }
    if (!best) break
    const unitI = units[best.i]
    const unitJ = units[best.j]
    if (!unitI || !unitJ) break
    let left = unitI
    let right = unitJ
    const flavorOrder = compareIds(unitI.flavor, unitJ.flavor)
    if (flavorOrder > 0 || (flavorOrder === 0 && unitI.order > unitJ.order)) {
      left = unitJ
      right = unitI
    }
    pizzas.push(createPizza(left.flavor, right.flavor, left.claims, right.claims))
    units.splice(best.j, 1)
    units.splice(best.i, 1)
  }

  // Одиночные половины: порядок (ранг вкуса, unitOrder).
  units.sort(
    (a, b) =>
      (rank.get(a.flavor) ?? Number.MAX_SAFE_INTEGER) -
        (rank.get(b.flavor) ?? Number.MAX_SAFE_INTEGER) || a.order - b.order,
  )
  for (const unit of units) {
    pizzas.push(createPizza(unit.flavor, null, unit.claims, []))
  }

  // Гавайская и любые half_allowed:false — только целиком, по 8 заявок.
  for (const flavor of priority) {
    if (!isWholeOnly(flavor)) continue
    const list = sortedClaims.get(flavor) ?? []
    for (let start = 0; start < list.length; start += 8) {
      const chunk = list.slice(start, start + 8)
      pizzas.push(createPizza(flavor, flavor, chunk.slice(4, 8), chunk.slice(0, 4)))
    }
  }

  pizzas.forEach((pizza, index) => {
    pizza.id = `p${String(index + 1).padStart(2, '0')}`
  })
  return pizzas
}

export function computeRepackMoves(oldPizzas: Pizza[], newPizzas: Pizza[]): RepackMove[] {
  const oldLocations = new Map<
    string,
    { pizzaId: string; sliceIndex: number; flavor: string; ownerId: string }
  >()
  for (const pizza of oldPizzas) {
    for (const slice of pizza.slices) {
      if (!slice.claimId || !slice.ownerId) continue
      const flavor = sliceFlavorId(pizza, slice.index)
      if (!flavor) continue
      oldLocations.set(slice.claimId, {
        pizzaId: pizza.id,
        sliceIndex: slice.index,
        flavor,
        ownerId: slice.ownerId,
      })
    }
  }
  const moves: RepackMove[] = []
  for (const pizza of newPizzas) {
    for (const slice of pizza.slices) {
      if (!slice.claimId || !slice.ownerId) continue
      const flavor = sliceFlavorId(pizza, slice.index)
      if (!flavor) continue
      const old = oldLocations.get(slice.claimId)
      // Новая заявка — не перемещение; перемещения считаем только для существовавших заявок.
      if (!old) continue
      if (
        old.pizzaId !== pizza.id ||
        old.sliceIndex !== slice.index ||
        old.flavor !== flavor
      ) {
        moves.push({
          claimId: slice.claimId,
          ownerId: slice.ownerId,
          flavor,
          fromPizzaId: old.pizzaId,
          fromSliceIndex: old.sliceIndex,
          toPizzaId: pizza.id,
          toSliceIndex: slice.index,
        })
      }
    }
  }
  return moves
}

export interface ClaimLocation {
  pizzaId: string
  sliceIndex: number
  flavor: FlavorId
}

export function findClaimLocation(pizzas: Pizza[], claimId: string): ClaimLocation | null {
  for (const pizza of pizzas) {
    for (const slice of pizza.slices) {
      if (slice.claimId !== claimId) continue
      const flavor = sliceFlavorId(pizza, slice.index)
      if (!flavor) continue
      return { pizzaId: pizza.id, sliceIndex: slice.index, flavor }
    }
  }
  return null
}

/** Предпросмотр D22 п.8: #N пиццы, куда попадёт следующая заявка актора вкуса flavor. */
export function previewFlavorPizzaNumber(state: AppState, flavor: FlavorId): number | null {
  if (!getMenuPizza(flavor)) return null
  const preview: Claim = {
    id: makeClaimId(state.gathering.nextClaimSeq),
    ownerId: state.actorId,
    flavor,
    claimedAt: state.now,
  }
  const claims = [...state.gathering.claims, preview]
  const firstClaimAt = computeFirstClaimAt(claims)
  const pizzas = packPizzas(claims, firstClaimAt)
  const location = findClaimLocation(pizzas, preview.id)
  if (!location) return null
  const index = pizzas.findIndex((pizza) => pizza.id === location.pizzaId)
  return index >= 0 ? index + 1 : null
}
