import { describe, expect, it } from 'vitest'
import {
  MENU,
  computeFirstClaimAt,
  occupiedCount,
  packPizzas,
  sliceFlavorId,
  type Claim,
  type Pizza,
} from '../src/core'

const NOW = 1_700_000_000_000
const OWNER_POOL = ['anya', 'borya', 'vera', 'dasha'] as const
const COUNTS = [0, 2, 4, 6, 8] as const
const SMALL_COUNTS = [0, 2, 4] as const
const SHORT_NAMES: Record<string, string> = {
  margherita: 'M',
  pepperoni: 'P',
  mushroom: 'Mu',
  bbq_chicken: 'BBQ',
  four_cheese: 'FC',
  hawaiian: 'H',
}

const halfFlavors = MENU.pizzas.filter((pizza) => pizza.half_allowed).map((pizza) => pizza.id)
const wholeOnlyFlavors = MENU.pizzas
  .filter((pizza) => !pizza.half_allowed)
  .map((pizza) => pizza.id)
// Гавайская (half_allowed:false) обязана быть в векторе отдельной координатой.
const flavors = [...halfFlavors, ...wholeOnlyFlavors.filter((id) => id === 'hawaiian')]
const hawaiianId = 'hawaiian'

expect(halfFlavors).toHaveLength(5)
expect(wholeOnlyFlavors).toContain(hawaiianId)

function vectorLabel(counts: Record<string, number>): string {
  const parts = flavors
    .filter((flavor) => (counts[flavor] ?? 0) > 0)
    .map((flavor) => `${SHORT_NAMES[flavor] ?? flavor}${counts[flavor]}`)
  return parts.length > 0 ? parts.join('+') : 'empty'
}

function buildClaims(counts: Record<string, number>): Claim[] {
  const claims: Claim[] = []
  let seq = 0
  flavors.forEach((flavor, flavorIndex) => {
    const count = counts[flavor] ?? 0
    for (let index = 0; index < count; index += 1) {
      seq += 1
      claims.push({
        id: `c${String(seq).padStart(5, '0')}`,
        ownerId: OWNER_POOL[seq % OWNER_POOL.length]!,
        flavor,
        claimedAt: NOW + flavorIndex * 1000 + index,
      })
    }
  })
  return claims
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function shuffle<T>(items: T[], seed: number): T[] {
  const result = [...items]
  const rng = seededRandom(seed)
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(rng() * (index + 1))
    const temp = result[index]!
    result[index] = result[swapIndex]!
    result[swapIndex] = temp
  }
  return result
}

function boardSignature(pizzas: Pizza[]): string {
  return JSON.stringify(
    pizzas.map((pizza) => ({
      id: pizza.id,
      halfA: pizza.halfA,
      halfB: pizza.halfB,
      status: pizza.status,
      slices: pizza.slices.map((slice) => ({
        index: slice.index,
        ownerId: slice.ownerId,
        claimId: slice.claimId ?? null,
        flavor: sliceFlavorId(pizza, slice.index),
      })),
    })),
  )
}

function iterVectors(
  domains: readonly (readonly number[])[],
  visit: (counts: Record<string, number>, index: number) => void,
): number {
  let index = 0
  const counts: Record<string, number> = {}
  const walk = (position: number): void => {
    if (position === flavors.length) {
      visit({ ...counts }, index)
      index += 1
      return
    }
    const flavor = flavors[position]!
    for (const value of domains[position]!) {
      counts[flavor] = value
      walk(position + 1)
    }
  }
  walk(0)
  return index
}

function maxPairsOracle(units: number[]): number {
  let best = 0
  const fullMask = (1 << units.length) - 1
  const search = (mask: number, pairs: number): void => {
    if (pairs + Math.floor(mask.toString(2).replace(/0/g, '').length / 2) <= best) return
    if (pairs > best) best = pairs
    let first = -1
    for (let index = 0; index < units.length; index += 1) {
      if (mask & (1 << index)) {
        first = index
        break
      }
    }
    if (first === -1) return
    // Оставить юнит без пары.
    search(mask & ~(1 << first), pairs)
    // Спарить с любым подходящим юнитом (сумма ≥ 6).
    for (let second = first + 1; second < units.length; second += 1) {
      if (!(mask & (1 << second))) continue
      if ((units[first] ?? 0) + (units[second] ?? 0) < 6) continue
      search(mask & ~(1 << first) & ~(1 << second), pairs + 1)
    }
  }
  search(fullMask, 0)
  return best
}

function oracleBest(counts: Record<string, number>): number {
  const units: number[] = []
  for (const flavor of halfFlavors) {
    const count = counts[flavor] ?? 0
    let rest = count
    while (rest >= 4) {
      units.push(4)
      rest -= 4
    }
    if (rest > 0) units.push(rest)
  }
  const hawaiianCount = counts[hawaiianId] ?? 0
  const hawaiianPizzas =
    Math.floor(hawaiianCount / 8) + (hawaiianCount % 8 >= 6 ? 1 : 0)
  return maxPairsOracle(units) + hawaiianPizzas
}

function implOrderedCount(pizzas: Pizza[]): number {
  return pizzas.filter((pizza) => occupiedCount(pizza) >= MENU.min_slices_to_order).length
}

describe('packing sweep: каноничность и оракул', () => {
  it('15625 векторов × 5 перемешиваний: подпись доски идентична (каноничность)', { timeout: 120000 }, () => {
    const started = performance.now()
    let vectorsChecked = 0
    let packCalls = 0
    const domains = flavors.map(() => COUNTS)
    iterVectors(domains, (counts) => {
      const claims = buildClaims(counts)
      if (claims.length === 0) {
        // Пустой спрос — пустая доска у любого порядка.
        for (let shuffleIndex = 0; shuffleIndex < 5; shuffleIndex += 1) {
          const shuffled = shuffle(claims, 1000 + shuffleIndex)
          const firstClaimAt = computeFirstClaimAt(shuffled)
          const pizzas = packPizzas(shuffled, firstClaimAt, MENU)
          packCalls += 1
          expect(pizzas).toHaveLength(0)
        }
        vectorsChecked += 1
        return
      }
      let reference: string | null = null
      for (let shuffleIndex = 0; shuffleIndex < 5; shuffleIndex += 1) {
        const shuffled = shuffle(
          claims,
          (vectorsChecked + 1) * 7919 + shuffleIndex * 104729,
        )
        const firstClaimAt = computeFirstClaimAt(shuffled)
        const pizzas = packPizzas(shuffled, firstClaimAt, MENU)
        packCalls += 1
        const signature = boardSignature(pizzas)
        if (reference === null) {
          reference = signature
        } else if (signature !== reference) {
          throw new Error(
            `Нарушена каноничность доски для вектора ${vectorLabel(counts)} (${JSON.stringify(counts)}), перемешивание ${shuffleIndex}`,
          )
        }
      }
      vectorsChecked += 1
    })
    expect(vectorsChecked).toBe(5 ** 6)
    expect(packCalls).toBe(5 ** 6 * 5)
    const elapsed = performance.now() - started
    console.log(
      `[packing-sweep] каноничность: ${vectorsChecked} векторов × 5 перемешиваний (${packCalls} вызовов packPizzas) за ${elapsed.toFixed(1)} мс`,
    )
  })

  it('оракул малых векторов {0,2,4}: нет ложного NO_ORDER, статистика жадности', { timeout: 120000 }, () => {
    const started = performance.now()
    const domains = flavors.map(() => SMALL_COUNTS)
    let checked = 0
    let breaks = 0
    let suboptimal = 0
    const examples: Array<{
      label: string
      counts: Record<string, number>
      greedy: number
      oracle: number
    }> = []
    const specific: Array<{
      label: string
      counts: Record<string, number>
      greedy: number
      oracle: number
    }> = []

    iterVectors(domains, (counts) => {
      const claims = buildClaims(counts)
      const firstClaimAt = computeFirstClaimAt(claims)
      const pizzas = packPizzas(claims, firstClaimAt, MENU)
      const greedy = implOrderedCount(pizzas)
      const oracle = oracleBest(counts)
      checked += 1

      if (oracle >= 1 && greedy === 0) {
        breaks += 1
        throw new Error(
          `Ложный NO_ORDER: вектор ${vectorLabel(counts)} (${JSON.stringify(counts)}), оракул=${oracle}, packPizzas=${greedy}`,
        )
      }
      expect(greedy).toBeLessThanOrEqual(oracle)

      if (greedy < oracle) {
        suboptimal += 1
        const entry = { label: vectorLabel(counts), counts, greedy, oracle }
        if (examples.length < 12) examples.push(entry)
        const isSpecificExample =
          counts.margherita === 4 &&
          counts.pepperoni === 4 &&
          counts.mushroom === 2 &&
          counts.bbq_chicken === 2 &&
          counts.four_cheese === 0 &&
          counts.hawaiian === 0
        if (isSpecificExample) specific.push(entry)
      }
    })

    expect(checked).toBe(3 ** 6)
    expect(breaks).toBe(0)
    expect(specific).toHaveLength(1)
    expect(specific[0]).toMatchObject({ greedy: 1, oracle: 2 })
    const elapsed = performance.now() - started
    console.log(
      `[packing-sweep] оракул {0,2,4}: ${checked} векторов за ${elapsed.toFixed(1)} мс; жадность уступает оракулу в ${suboptimal} векторах (${((suboptimal / checked) * 100).toFixed(1)}%); ложных NO_ORDER: ${breaks}`,
    )
    console.log(
      `[packing-sweep] примеры vector → greedy vs oracle: ${examples
        .map((item) => `${item.label} → ${item.greedy} vs ${item.oracle}`)
        .join('; ')}`,
    )
    console.log(
      `[packing-sweep] M4+P4+Mu2+BBQ2: ${specific
        .map((item) => `${item.label} → ${item.greedy} vs ${item.oracle}`)
        .join('; ')}`,
    )
    expect(suboptimal).toBeGreaterThan(0)
  })
})
