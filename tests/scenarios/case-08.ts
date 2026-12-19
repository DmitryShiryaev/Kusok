import { describe, expect, it } from 'vitest'
import { apply, as, baseState } from '../helpers'
import {
  renderBoard,
  renderFlavorPicker,
  screenText,
} from './screen'

function boardShape(state: ReturnType<typeof baseState>) {
  return state.gathering.pizzas.map((pizza) => ({
    id: pizza.id,
    halfA: pizza.halfA,
    halfB: pizza.halfB,
    status: pizza.status,
    slices: pizza.slices.map((slice) => ({
      index: slice.index,
      ownerId: slice.ownerId,
      flavor: slice.index >= 4 ? pizza.halfA : pizza.halfB,
    })),
  }))
}

describe('CASES №8: двое одновременно берут кусок', () => {
  it('порядок двух claim не теряет заявки и даёт одну каноническую доску', async () => {
    const fromAnya = apply(as(baseState(), 'anya'), {
      type: 'CLAIM_FLAVOR_SLICE',
      flavor: 'margherita',
    })
    const branchA = apply(as(fromAnya, 'borya'), {
      type: 'CLAIM_FLAVOR_SLICE',
      flavor: 'margherita',
    })
    const fromBorya = apply(as(baseState(), 'borya'), {
      type: 'CLAIM_FLAVOR_SLICE',
      flavor: 'margherita',
    })
    const branchB = apply(as(fromBorya, 'anya'), {
      type: 'CLAIM_FLAVOR_SLICE',
      flavor: 'margherita',
    })

    for (const state of [branchA, branchB]) {
      expect(state.gathering.claims).toHaveLength(2)
      expect(new Set(state.gathering.claims.map((claim) => claim.ownerId))).toEqual(
        new Set(['anya', 'borya']),
      )
      expect(new Set(state.gathering.claims.map((claim) => claim.id)).size).toBe(2)
      expect(state.gathering.pizzas).toHaveLength(1)
      const p01 = state.gathering.pizzas[0]!
      expect(p01.id).toBe('p01')
      expect(p01.slices.filter((slice) => slice.ownerId !== null)).toHaveLength(2)
      const claimIds = p01.slices.map((slice) => slice.claimId).filter(Boolean)
      expect(new Set(claimIds).size).toBe(2)
      for (const slice of p01.slices) {
        if (!slice.ownerId) continue
        const claim = state.gathering.claims.find((item) => item.id === slice.claimId)
        expect(claim?.ownerId).toBe(slice.ownerId)
        expect(claim?.flavor).toBe('margherita')
      }
    }
    // При одинаковом виртуальном времени раскладка по владельцам/вкусам идентична.
    expect(boardShape(branchA)).toEqual(boardShape(branchB))

    const screenState = as(branchA, 'anya')
    const boardHtml = await renderBoard(screenState)
    const boardText = screenText(boardHtml)
    expect(boardText).toContain('2/8 · одиночная половина')
    // Владельцы видны инициалами и aria-label.
    expect(boardHtml).toContain('занят: Аня (вы)')
    expect(boardHtml).toContain('занят: Боря')
    expect(boardText).toContain('А')
    expect(boardText).toContain('Б')

    const pickerText = screenText(await renderFlavorPicker(screenState))
    expect(pickerText).toContain('Мои куски')
    expect(pickerText).toContain('моих кусков: 1')
    expect(pickerText).toContain('Освободить')
  })
})
