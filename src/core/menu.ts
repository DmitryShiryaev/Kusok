import menuJson from '../../data/menu.json'
import type { Menu, MenuPizza, Pizza, SliceState } from './types'

export const MENU: Menu = menuJson as unknown as Menu

export const SLICES_PER_PIZZA = MENU.slices_per_pizza
export const SLICES_PER_HALF = MENU.slices_per_half
export const MIN_SLICES_TO_ORDER = MENU.min_slices_to_order
export const DELIVERY_FEE_KOPECKS = MENU.delivery_fee * 100

export function getMenuPizza(flavorId: string, menu: Menu = MENU): MenuPizza | undefined {
  return menu.pizzas.find((pizza) => pizza.id === flavorId)
}

export function wholePriceKopecks(flavorId: string, menu: Menu = MENU): number {
  const pizza = getMenuPizza(flavorId, menu)
  if (!pizza) return 0
  return pizza.price * 100
}

export function halfPriceKopecks(flavorId: string | null, menu: Menu = MENU): number {
  if (!flavorId) return 0
  return Math.floor(wholePriceKopecks(flavorId, menu) / 2)
}

export function baseSliceKopecks(flavorId: string, menu: Menu = MENU): number {
  // В menu.json все цены кратны 10 ₽, поэтому цена куска = цена / 8 точная в копейках.
  return Math.floor(wholePriceKopecks(flavorId, menu) / menu.slices_per_pizza)
}

export function pizzaTotalKopecks(pizza: Pick<Pizza, 'halfA' | 'halfB'>, menu: Menu = MENU): number {
  return halfPriceKopecks(pizza.halfA, menu) + halfPriceKopecks(pizza.halfB, menu)
}

/**
 * Индексы 0..3 — правая половина (halfB), 4..7 — левая (halfA).
 * По часовой стрелке от верхнего правого сектора.
 */
export function sliceFlavorId(
  pizza: Pick<Pizza, 'halfA' | 'halfB'>,
  sliceIndex: number,
): string | null {
  return sliceIndex >= 4 ? pizza.halfA : pizza.halfB
}

export function sliceId(pizzaId: string, sliceIndex: number): string {
  return `${pizzaId}:${sliceIndex}`
}

export function occupiedCount(pizza: Pick<Pizza, 'slices'>): number {
  return pizza.slices.reduce((sum, slice) => (slice.ownerId ? sum + 1 : sum), 0)
}

export function sliceState(pizza: Pizza, sliceIndex: number): SliceState {
  const slice = pizza.slices[sliceIndex]
  if (!slice) return 'FREE'
  if (pizza.status === 'ORDERED') {
    return slice.ownerId ? 'ORDERED' : 'COMMON'
  }
  if (pizza.status === 'CANCELLED') {
    return 'FREE'
  }
  return slice.ownerId ? 'CLAIMED' : 'FREE'
}

export function validateFlavors(
  halfA: string | null,
  halfB: string | null,
  menu: Menu = MENU,
): { ok: true } | { ok: false; error: string } {
  if (halfA === null && halfB === null) {
    return { ok: false, error: 'У пиццы нет ни одной половины' }
  }
  if (halfA === null || halfB === null) {
    const single = halfA !== null ? halfA : halfB
    if (single === null) return { ok: false, error: 'У пиццы нет ни одной половины' }
    const pizza = getMenuPizza(single, menu)
    if (!pizza) return { ok: false, error: 'Неизвестный вкус' }
    if (!pizza.half_allowed) {
      return { ok: false, error: 'Гавайская только целиком — половинкой нельзя' }
    }
    if (halfA === null) {
      return { ok: false, error: 'Одиночная половина должна быть левой (halfA)' }
    }
    return { ok: true }
  }
  const a = getMenuPizza(halfA, menu)
  const b = getMenuPizza(halfB, menu)
  if (!a || !b) {
    return { ok: false, error: 'Неизвестный вкус' }
  }
  if (halfA !== halfB && (!a.half_allowed || !b.half_allowed)) {
    return { ok: false, error: 'Гавайская только целиком — половинкой нельзя' }
  }
  return { ok: true }
}

export function pizzaLabel(pizza: Pick<Pizza, 'halfA' | 'halfB'>, menu: Menu = MENU): string {
  const a = pizza.halfA ? (getMenuPizza(pizza.halfA, menu)?.name ?? pizza.halfA) : null
  const b = pizza.halfB ? (getMenuPizza(pizza.halfB, menu)?.name ?? pizza.halfB) : null
  if (a && b) return pizza.halfA === pizza.halfB ? a : `${a} / ${b}`
  if (a) return `${a} · пустая вторая половина`
  if (b) return `пустая первая половина · ${b}`
  return 'пустая пицца'
}

export function isPizzaReady(pizza: Pick<Pizza, 'status' | 'slices'>): boolean {
  return pizza.status === 'ACTIVE' && occupiedCount(pizza) >= MIN_SLICES_TO_ORDER
}

export function compareIds(a: string, b: string): number {
  const left = Array.from(a)
  const right = Array.from(b)
  const length = Math.min(left.length, right.length)
  for (let i = 0; i < length; i += 1) {
    const ac = left[i]?.codePointAt(0) ?? 0
    const bc = right[i]?.codePointAt(0) ?? 0
    if (ac !== bc) return ac < bc ? -1 : 1
  }
  if (left.length === right.length) return 0
  return left.length < right.length ? -1 : 1
}
