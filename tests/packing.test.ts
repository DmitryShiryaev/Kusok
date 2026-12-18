import { describe, expect, it } from 'vitest'
import { occupiedCount, sliceFlavorId } from '../src/core/menu'
import { previewFlavorPizzaNumber } from '../src/core/packing'
import {
  apply,
  as,
  baseState,
  claimSlices,
  closeEarly,
  expectMoneyInvariants,
  money,
  releaseSlice,
} from './helpers'
import type { AppState } from '../src/core'

const EATERS = ['anya', 'borya', 'vera', 'dasha'] as const

function addFlavor(state: AppState, flavor: string, count: number): AppState {
  let next = state
  for (let i = 0; i < count; i += 1) {
    next = claimSlices(next, EATERS[i % EATERS.length]!, flavor, 1)
  }
  return next
}

function boardSignature(state: AppState) {
  return state.gathering.pizzas.map((pizza) => ({
    id: pizza.id,
    halfA: pizza.halfA,
    halfB: pizza.halfB,
    status: pizza.status,
    cancelReason: pizza.cancelReason ?? null,
    occupied: occupiedCount(pizza),
    owners: pizza.slices.map((slice) => slice.ownerId),
  }))
}

function sliceFlavors(state: AppState) {
  return state.gathering.pizzas.map((pizza) => ({
    id: pizza.id,
    halfA: pizza.halfA,
    halfB: pizza.halfB,
    flavors: pizza.slices.map((slice) => sliceFlavorId(pizza, slice.index)),
  }))
}

describe('каноническая упаковка: баги и порядок кликов', () => {
  it('M4+P4+Mu2 → одна пицца 8 в заказе, Mu2 отменена (не NO_ORDER)', () => {
    let state = baseState()
    state = addFlavor(state, 'margherita', 4)
    state = addFlavor(state, 'pepperoni', 4)
    state = addFlavor(state, 'mushroom', 2)
    state = closeEarly(state)

    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.result?.orderedPizzaIds).toEqual(['p01'])
    const p01 = state.gathering.pizzas.find((p) => p.id === 'p01')
    expect(p01?.status).toBe('ORDERED')
    expect(occupiedCount(p01!)).toBe(8)
    expect([p01?.halfA, p01?.halfB].sort()).toEqual(['margherita', 'pepperoni'])

    const mu = state.gathering.pizzas.find((p) => p.halfA === 'mushroom')
    expect(mu?.status).toBe('CANCELLED')
    expect(mu?.cancelReason).toBe('underfilled')
    expect(mu?.halfB).toBeNull()
    expect(occupiedCount(mu!)).toBe(0)
    expect(mu?.slices.every((slice) => slice.ownerId === null)).toBe(true)
    expect(state.gathering.result?.cancelledPizzaIds).toEqual([mu?.id])
    expectMoneyInvariants(money(state))
  })

  it('P2+Mu2+M4 → M4+P2=6 в заказе (приоритет ранней заявки P), НЕ NO_ORDER', () => {
    let state = baseState()
    // P заявлен раньше, затем Mu, затем M; виртуальное время задаёт firstClaimAt.
    state = addFlavor(state, 'pepperoni', 2)
    state = apply(state, { type: 'SET_TIME', to: state.now + 1000 })
    state = addFlavor(state, 'mushroom', 2)
    state = apply(state, { type: 'SET_TIME', to: state.now + 1000 })
    state = addFlavor(state, 'margherita', 4)
    state = closeEarly(state)

    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.result?.orderedPizzaIds).toEqual(['p01'])
    const p01 = state.gathering.pizzas.find((p) => p.id === 'p01')
    expect([p01?.halfA, p01?.halfB].sort()).toEqual(['margherita', 'pepperoni'])
    expect(occupiedCount(p01!)).toBe(6)
    const mu = state.gathering.pizzas.find((p) => p.halfA === 'mushroom')
    expect(mu?.status).toBe('CANCELLED')
    expect(mu?.cancelReason).toBe('underfilled')
    expectMoneyInvariants(money(state))
  })

  it('детерминизм: перестановка порядка кликов при одинаковом времени не меняет доску', () => {
    const sequences: Array<Array<[string, number]>> = [
      [
        ['pepperoni', 2],
        ['mushroom', 2],
        ['margherita', 4],
      ],
      [
        ['margherita', 4],
        ['pepperoni', 2],
        ['mushroom', 2],
      ],
      [
        ['mushroom', 2],
        ['margherita', 4],
        ['pepperoni', 2],
      ],
    ]
    const signatures = sequences.map((sequence) => {
      let state = baseState()
      for (const [flavor, count] of sequence) {
        for (let i = 0; i < count; i += 1) {
          state = claimSlices(state, EATERS[i % EATERS.length]!, flavor, 1)
        }
      }
      return {
        open: boardSignature(state),
        flavors: sliceFlavors(state),
      }
    })
    expect(signatures[1]).toEqual(signatures[0])
    expect(signatures[2]).toEqual(signatures[0])
  })
})

describe('пересборка при изменении спроса (open)', () => {
  it('перемещённые существующие заявки попадают в movedClaimIds и лог repack', () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'pepperoni', 4) // p01 single half P4 слева (срезы 4..7)
    expect(state.gathering.movedClaimIds).toEqual([])
    state = claimSlices(state, 'borya', 'margherita', 1) // p01 P4 + p02 M1 (пара <6)
    expect(state.gathering.movedClaimIds).toEqual([])
    const movedBefore = new Set(state.gathering.claims.map((claim) => claim.id))
    state = claimSlices(state, 'borya', 'margherita', 1) // P4+M2=6 → M слева, P справа
    const p01 = state.gathering.pizzas.find((p) => p.id === 'p01')
    expect(p01?.halfA).toBe('margherita')
    expect(p01?.halfB).toBe('pepperoni')
    expect(occupiedCount(p01!)).toBe(6)
    // 4 существующие P-заявки переехали в правую половину + ранее созданная M1-заявка
    // переехала из одиночной p02 в общую пиццу p01; новая M2-заявка не считается перемещением.
    expect(state.gathering.movedClaimIds).toHaveLength(5)
    expect(state.gathering.movedClaimIds.every((id) => movedBefore.has(id))).toBe(true)
    const repackLog = [...state.gathering.log].reverse().find((entry) => entry.kind === 'repack')
    expect(repackLog).toBeTruthy()
    expect(repackLog?.moves).toHaveLength(5)
    expect(repackLog?.text).toContain('Пересборка')
  })
})

describe('каноническая упаковка: приоритеты и жадность', () => {
  it('3 вкуса по 4 → одна пицца 8, третий вкус отменён по приоритету', () => {
    let state = baseState()
    state = addFlavor(state, 'pepperoni', 4) // t0 — приоритет 1
    state = apply(state, { type: 'SET_TIME', to: state.now + 1000 })
    state = addFlavor(state, 'margherita', 4) // t1 — приоритет 2
    state = apply(state, { type: 'SET_TIME', to: state.now + 1000 })
    state = addFlavor(state, 'mushroom', 4) // t2 — приоритет 3
    state = closeEarly(state)

    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.result?.orderedPizzaIds).toEqual(['p01'])
    const p01 = state.gathering.pizzas.find((p) => p.id === 'p01')
    expect([p01?.halfA, p01?.halfB].sort()).toEqual(['margherita', 'pepperoni'])
    const mu = state.gathering.pizzas.find((p) => p.halfA === 'mushroom')
    expect(mu?.status).toBe('CANCELLED')
    expect(mu?.cancelReason).toBe('underfilled')
    expect(money(state).orderedPizzaIds).toEqual(['p01'])
  })

  it('4 вкуса по 4 → две пиццы по 8', () => {
    let state = baseState()
    state = addFlavor(state, 'margherita', 4)
    state = apply(state, { type: 'SET_TIME', to: state.now + 1000 })
    state = addFlavor(state, 'pepperoni', 4)
    state = apply(state, { type: 'SET_TIME', to: state.now + 1000 })
    state = addFlavor(state, 'mushroom', 4)
    state = apply(state, { type: 'SET_TIME', to: state.now + 1000 })
    state = addFlavor(state, 'bbq_chicken', 4)
    state = closeEarly(state)

    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.result?.orderedPizzaIds).toEqual(['p01', 'p02'])
    expect(state.gathering.pizzas).toHaveLength(2)
    expect(state.gathering.pizzas.every((p) => p.status === 'ORDERED')).toBe(true)
    expect(occupiedCount(state.gathering.pizzas[0]!)).toBe(8)
    expect(occupiedCount(state.gathering.pizzas[1]!)).toBe(8)
    expect(state.gathering.result?.cancelledPizzaIds).toEqual([])
  })

  it('2+2+2 → NO_ORDER обоснованно (ни одна пара <6)', () => {
    let state = baseState()
    state = addFlavor(state, 'margherita', 2)
    state = addFlavor(state, 'pepperoni', 2)
    state = addFlavor(state, 'mushroom', 2)
    expect(state.gathering.pizzas).toHaveLength(3)
    expect(state.gathering.pizzas.every((p) => p.halfB === null)).toBe(true)
    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_NO_ORDER')
    expect(state.gathering.result?.message).toContain('Ни одна пицца не набрала')
    expect(
      state.gathering.pizzas.every(
        (p) => p.status === 'CANCELLED' && p.cancelReason === 'underfilled',
      ),
    ).toBe(true)
    expect(Object.values(money(state).persons).every((p) => p.payableKopecks === 0)).toBe(true)
  })

  it('M4+P4+Mu2+BBQ2: жадность даёт 8, остальные половины 2+2 отменены (известное ограничение)', () => {
    let state = baseState()
    state = addFlavor(state, 'margherita', 4)
    state = addFlavor(state, 'pepperoni', 4)
    state = addFlavor(state, 'mushroom', 2)
    state = addFlavor(state, 'bbq_chicken', 2)
    state = closeEarly(state)

    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.result?.orderedPizzaIds).toEqual(['p01'])
    expect(state.gathering.pizzas).toHaveLength(3)
    const ordered = state.gathering.pizzas.find((p) => p.status === 'ORDERED')
    expect(occupiedCount(ordered!)).toBe(8)
    const cancelled = state.gathering.pizzas.filter((p) => p.status === 'CANCELLED')
    expect(cancelled).toHaveLength(2)
    expect(cancelled.every((p) => p.halfB === null && p.cancelReason === 'underfilled')).toBe(true)
    // Альтернатива 6+6 (M4+Mu2, P4+BBQ2) жадностью не выбирается — зафиксировано в D22.
    expect(money(state).orderedPizzaIds).toHaveLength(1)
  })
})

describe('каноническая упаковка: гавайская', () => {
  it('H9 → 8 в заказе + 1 отменена; H14 → 8 + 6 обе в заказе', () => {
    let state9 = baseState()
    state9 = addFlavor(state9, 'hawaiian', 9)
    expect(state9.gathering.pizzas.every((p) => p.halfA === 'hawaiian' && p.halfB === 'hawaiian')).toBe(
      true,
    )
    state9 = closeEarly(state9)
    expect(state9.gathering.status).toBe('CLOSED_ORDER')
    expect(state9.gathering.result?.orderedPizzaIds).toEqual(['p01'])
    const h9second = state9.gathering.pizzas.find((p) => p.id === 'p02')
    expect(h9second?.status).toBe('CANCELLED')
    expect(h9second?.cancelReason).toBe('underfilled')
    expect(h9second?.halfA).toBe('hawaiian')
    expect(h9second?.halfB).toBe('hawaiian')

    let state14 = baseState()
    state14 = addFlavor(state14, 'hawaiian', 14)
    state14 = closeEarly(state14)
    expect(state14.gathering.status).toBe('CLOSED_ORDER')
    expect(state14.gathering.result?.orderedPizzaIds).toEqual(['p01', 'p02'])
    expect(state14.gathering.pizzas).toHaveLength(2)
    expect(occupiedCount(state14.gathering.pizzas[0]!)).toBe(8)
    expect(occupiedCount(state14.gathering.pizzas[1]!)).toBe(6)
    expect(state14.gathering.result?.cancelledPizzaIds).toEqual([])
  })

  it('H4+M4 не смешиваются: обе недобранные → NO_ORDER', () => {
    let state = baseState()
    state = addFlavor(state, 'hawaiian', 4)
    state = addFlavor(state, 'margherita', 4)
    for (const pizza of state.gathering.pizzas) {
      const halves = [pizza.halfA, pizza.halfB]
      expect(halves.includes('hawaiian') && halves.includes('margherita')).toBe(false)
    }
    expect(state.gathering.pizzas).toHaveLength(2)
    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_NO_ORDER')
    expect(state.gathering.pizzas.every((p) => p.status === 'CANCELLED')).toBe(true)
  })
})

describe('каноническая упаковка: предпросмотр и firstClaimAt', () => {
  it('previewFlavorPizzaNumber считает #N тем же алгоритмом с пробной заявкой актора', () => {
    let state = baseState()
    expect(previewFlavorPizzaNumber(state, 'margherita')).toBe(1)
    state = addFlavor(state, 'margherita', 4) // one full half
    // следующая M-заявка от zoya (позже anya..dasha в сортировке ownerId) попадёт в остаток → #2
    state = as(state, 'zoya')
    expect(previewFlavorPizzaNumber(state, 'margherita')).toBe(2)
    // следующая P-заявка: P1 одиночная половина, упадёт в p02
    expect(previewFlavorPizzaNumber(state, 'pepperoni')).toBe(2)
  })

  it('firstClaimAt пересчитывается при release/leave и перемотке назад', () => {
    let state = baseState()
    // anya первой берёт P в t0, zoya берёт P в t0+10с
    state = claimSlices(state, 'anya', 'pepperoni', 1)
    state = apply(state, { type: 'SET_TIME', to: state.now + 10000 })
    state = claimSlices(state, 'zoya', 'pepperoni', 1)
    expect(state.gathering.firstClaimAt.pepperoni).toBe(state.now - 10000)
    const anyaClaim = state.gathering.claims.find((claim) => claim.ownerId === 'anya')
    expect(anyaClaim).toBeTruthy()
    // удалили самую раннюю заявку → минимум стал временем zoya
    state = apply(as(state, 'anya'), { type: 'RELEASE_CLAIM', claimId: anyaClaim!.id })
    expect(state.gathering.firstClaimAt.pepperoni).toBe(state.now)
    // перемотка назад и новая заявка с меньшим now опускают минимум
    state = apply(state, { type: 'SET_TIME', to: state.now - 5000 })
    state = claimSlices(state, 'vera', 'pepperoni', 1)
    expect(state.gathering.firstClaimAt.pepperoni).toBe(state.now)
    // при удалении всех заявок вкуса ключ исчезает
    for (const claim of state.gathering.claims.filter((item) => item.flavor === 'pepperoni')) {
      const owner = claim.ownerId
      state = apply(as(state, owner), { type: 'RELEASE_CLAIM', claimId: claim.id })
    }
    expect(state.gathering.firstClaimAt.pepperoni).toBeUndefined()
  })

  it('одиночная половина: release заявки пересобирает/убирает доску', () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 1)
    expect(state.gathering.pizzas[0]?.halfB).toBeNull()
    const claim = state.gathering.claims[0]!
    state = apply(as(state, 'anya'), { type: 'RELEASE_CLAIM', claimId: claim.id })
    expect(state.gathering.pizzas).toHaveLength(0)
    // helper по месту тоже работает через claimId
    state = claimSlices(state, 'anya', 'margherita', 1)
    state = releaseSlice(state, 'anya', state.gathering.pizzas[0]!.id, 4)
    expect(state.gathering.pizzas).toHaveLength(0)
  })
})
