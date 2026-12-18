import { describe, expect, it } from 'vitest'
import {
  allocateLargestRemainder,
  ceilToRubleKopecks,
  discountKopecks,
  discountPercentFor,
} from '../src/core/money'
import { baseSliceKopecks, halfPriceKopecks, pizzaTotalKopecks } from '../src/core/menu'
import {
  apply,
  as,
  baseState,
  claimSlices,
  closeEarly,
  expectMoneyInvariants,
  money,
} from './helpers'

describe('деньги: помощники', () => {
  it('LR 1000/3: 333.34 + 333.33 + 333.33, ceil до рубля → 1002, копилка +2.00', () => {
    const exact = allocateLargestRemainder(100000, [
      { id: 'anya', weight: 1 },
      { id: 'borya', weight: 1 },
      { id: 'vera', weight: 1 },
    ])
    expect(exact).toEqual({ anya: 33334, borya: 33333, vera: 33333 })
    const payable = Object.values(exact).map(ceilToRubleKopecks)
    expect(payable).toEqual([33400, 33400, 33400])
    expect(payable.reduce((a, b) => a + b, 0)).toBe(100200)
    expect(100200 - 100000).toBe(200)
  })

  it('LR 290/3: 96.67 + 96.67 + 96.66 по id', () => {
    const shares = allocateLargestRemainder(29000, [
      { id: 'borya', weight: 1 },
      { id: 'anya', weight: 1 },
      { id: 'vera', weight: 1 },
    ])
    expect(shares).toEqual({ anya: 9667, borya: 9667, vera: 9666 })
  })

  it('LR: тай-брейк по строковому id, а не по locale', () => {
    const shares = allocateLargestRemainder(2, [
      { id: 'p10', weight: 1 },
      { id: 'p02', weight: 1 },
    ])
    expect(shares).toEqual({ p02: 1, p10: 1 })
    const shares2 = allocateLargestRemainder(1, [
      { id: 'p10', weight: 1 },
      { id: 'p02', weight: 1 },
    ])
    expect(shares2).toEqual({ p02: 1, p10: 0 })
  })

  it('скидка half-up до копейки', () => {
    expect(discountKopecks(12345, 10)).toBe(1235)
    expect(discountKopecks(12344, 10)).toBe(1234)
    expect(discountKopecks(69000, 5)).toBe(3450)
    expect(discountKopecks(69000, 0)).toBe(0)
  })

  it('ceil до рубля вверх', () => {
    expect(ceilToRubleKopecks(0)).toBe(0)
    expect(ceilToRubleKopecks(1)).toBe(100)
    expect(ceilToRubleKopecks(33333)).toBe(33400)
    expect(ceilToRubleKopecks(33334)).toBe(33400)
    expect(ceilToRubleKopecks(33400)).toBe(33400)
  })

  it('тиры скидок из menu.json', () => {
    expect(discountPercentFor(0)).toBe(0)
    expect(discountPercentFor(2)).toBe(0)
    expect(discountPercentFor(3)).toBe(5)
    expect(discountPercentFor(4)).toBe(5)
    expect(discountPercentFor(5)).toBe(10)
    expect(discountPercentFor(6)).toBe(10)
  })

  it('цены половин и базовых кусков', () => {
    expect(halfPriceKopecks('four_cheese')).toBe(44500)
    expect(halfPriceKopecks('margherita')).toBe(34500)
    expect(pizzaTotalKopecks({ halfA: 'four_cheese', halfB: 'margherita' })).toBe(79000)
    expect(baseSliceKopecks('four_cheese')).toBe(11125)
    expect(baseSliceKopecks('margherita')).toBe(8625)
  })
})

describe('деньги: сборка заказа', () => {
  it('6/8 одного вкуса: 690/6 = 115 ₽ за кусок, два COMMON, инварианты', () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 2)
    state = claimSlices(state, 'borya', 'margherita', 2)
    state = claimSlices(state, 'vera', 'margherita', 2)
    expect(state.gathering.pizzas).toHaveLength(1)
    const live = money(state)
    expect(live.orderedPizzaIds).toEqual(['p01'])
    expect(live.persons.anya?.pizzaKopecks).toBe(23000)
    expect(live.persons.anya?.slices.every((slice) => slice.chargedKopecks === 11500)).toBe(true)
    expect(live.eaters).toEqual(['anya', 'borya', 'vera'])
    expectMoneyInvariants(live)

    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_ORDER')
    expect(state.gathering.pizzas.find((p) => p.id === 'p01')?.status).toBe('ORDERED')
    const final = money(state)
    expect(final.persons.anya?.payableKopecks).toBe(32700)
    expect(final.persons.anya?.contributionKopecks).toBe(33)
    expect(final.persons.vera?.contributionKopecks).toBe(34)
    expect(final.bankContributionKopecks).toBe(100)
    expectMoneyInvariants(final)
    expect(state.bank.totalKopecks).toBe(100)
  })

  it('смешанные половины: автоматическая пицца, хост меняет пустую половину, 790 ₽ = 445 + 345', () => {
    let state = baseState()
    // первый кусок маргариты создаёт авто-пиццу p01 (целиком маргарита)
    state = claimSlices(state, 'anya', 'margherita', 1)
    expect(state.gathering.pizzas.find((p) => p.id === 'p01')?.halfB).toBe('margherita')
    // правая половина занята (slice 0), левая пустая — хост делает её «Четыре сыра»
    state = apply(as(state, state.hostId), {
      type: 'SET_PIZZA_FLAVORS',
      pizzaId: 'p01',
      halfA: 'four_cheese',
      halfB: 'margherita',
    })
    // дальше участники выбирают вкус из меню: куски попадают в подходящую смешанную p01
    state = claimSlices(state, 'anya', 'four_cheese', 2)
    state = claimSlices(state, 'borya', 'margherita', 2)
    state = claimSlices(state, 'vera', 'four_cheese', 1)
    expect(state.gathering.pizzas).toHaveLength(1)

    const live = money(state)
    expect(live.subtotalKopecks).toBe(79000)
    expect(live.pizzas.p01?.totalKopecks).toBe(79000)
    expect(live.pizzas.p01?.baseSliceKopecks.four_cheese).toBe(11125)
    expect(live.pizzas.p01?.baseSliceKopecks.margherita).toBe(8625)
    expect(
      live.pizzas.p01?.sliceCharges.reduce((sum, charge) => sum + charge.chargedKopecks, 0),
    ).toBe(79000)
    expectMoneyInvariants(live)
    const closed = closeEarly(state)
    expect(closed.gathering.result?.status).toBe('CLOSED_ORDER')
    expect(closed.gathering.result?.money.subtotalKopecks).toBe(79000)
    expectMoneyInvariants(closed.gathering.result!.money)
  })

  it('скидка 5% на 3 пиццы и 10% на 5 пицц: доска генерируется из кусков', () => {
    let state = baseState()
    const eaters = ['anya', 'borya', 'vera']
    for (let i = 0; i < 22; i += 1) {
      state = claimSlices(state, eaters[i % eaters.length]!, 'margherita', 1)
    }
    let live = money(state)
    expect(live.orderedPizzaIds).toEqual(['p01', 'p02', 'p03'])
    expect(live.discountPercent).toBe(5)
    expect(live.subtotalKopecks).toBe(207000)
    expect(live.discountKopecks).toBe(10350)
    expect(live.invoiceKopecks).toBe(196650 + 29000)
    expectMoneyInvariants(live)

    for (let i = 22; i < 38; i += 1) {
      state = claimSlices(state, eaters[i % eaters.length]!, 'margherita', 1)
    }
    live = money(state)
    expect(live.orderedPizzaIds).toEqual(['p01', 'p02', 'p03', 'p04', 'p05'])
    expect(live.discountPercent).toBe(10)
    expect(live.subtotalKopecks).toBe(345000)
    expect(live.discountKopecks).toBe(34500)
    expect(live.invoiceKopecks).toBe(310500 + 29000)
    expectMoneyInvariants(live)
  })

  it('пустой сбор и NO_ORDER не трогают копилку и обнуляют долги', () => {
    let state = baseState()
    state = closeEarly(state)
    expect(state.gathering.status).toBe('CLOSED_NO_ORDER')
    expect(state.gathering.result?.message).toContain('Ни одна пицца не набрала')
    expect(Object.values(money(state).persons).every((p) => p.payableKopecks === 0)).toBe(true)
    expect(state.bank.totalKopecks).toBe(0)
    expect(state.gathering.result?.money.deliveryTotalKopecks).toBe(0)
  })
})
