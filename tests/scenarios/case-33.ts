import { describe, expect, it } from 'vitest'
import { as, baseState, claimSlices, closeEarly, money } from '../helpers'
import { apply } from '../helpers'
import {
  countOccurrences,
  renderBoard,
  renderFlavorPicker,
  renderLogPanel,
  screenText,
} from './screen'

describe('CASES №33: пересборка доски и перемещения', () => {
  it('пересборка при изменении спроса: movedClaimIds, подсветка и лог repack', async () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'pepperoni', 4) // p01 P4 одиночная
    state = claimSlices(state, 'borya', 'margherita', 1) // p02 M1 одиночная
    expect(state.gathering.pizzas).toHaveLength(2)
    expect(state.gathering.pizzas.every((pizza) => pizza.halfB === null)).toBe(true)

    state = claimSlices(state, 'vera', 'margherita', 1) // P4+M2 → смешанная пара 6/8
    expect(state.gathering.pizzas).toHaveLength(1)
    const p01 = state.gathering.pizzas[0]!
    expect(p01.halfA).toBe('margherita')
    expect(p01.halfB).toBe('pepperoni')
    expect(state.gathering.movedClaimIds).toHaveLength(5)
    const repackLog = state.gathering.log.find((entry) => entry.kind === 'repack')
    expect(repackLog?.moves).toHaveLength(5)

    const boardHtml = await renderBoard(state)
    expect(countOccurrences(boardHtml, 'slice-seat--moved')).toBe(5)
    const pickerText = screenText(await renderFlavorPicker(as(state, 'anya')))
    expect(pickerText).toContain('перемещён')
    const logText = screenText(await renderLogPanel(state))
    expect(logText).toContain('Пересборка:')
    expect(logText).toContain('перемещений: 5')

    // При закрытии всегда пишется лог пересборки (даже без перемещений).
    const closed = closeEarly(state)
    expect(closed.gathering.status).toBe('CLOSED_ORDER')
    const closeRepack = closed.gathering.log.find(
      (entry) => entry.kind === 'repack' && entry.text.includes('Пересборка при закрытии'),
    )
    expect(closeRepack).toBeTruthy()
    expect(closeRepack?.text).toContain('в заказе: 1')
    expect(screenText(await renderLogPanel(closed))).toContain('Пересборка при закрытии')
  })

  it('хост-отмена пиццы удаляет её заявки и пересобирает доску с перемещениями', async () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 8) // p01
    state = claimSlices(state, 'borya', 'pepperoni', 4) // p02
    expect(state.gathering.pizzas).toHaveLength(2)

    state = apply(as(state, state.hostId), { type: 'CANCEL_PIZZA', pizzaId: 'p01' })
    expect(state.gathering.claims.every((claim) => claim.flavor === 'pepperoni')).toBe(true)
    expect(state.gathering.pizzas).toHaveLength(1)
    expect(state.gathering.pizzas[0]).toMatchObject({
      id: 'p01',
      halfA: 'pepperoni',
      halfB: null,
      status: 'ACTIVE',
    })
    expect(state.gathering.movedClaimIds).toHaveLength(4)
    expect(money(state).invoiceKopecks).toBe(0)

    const boardHtml = await renderBoard(state)
    expect(countOccurrences(boardHtml, 'slice-seat--moved')).toBe(4)
    const boardText = screenText(boardHtml)
    expect(boardText).toContain('Пепперони · пустая вторая половина')
    expect(boardText).toContain('4/8 · одиночная половина')
    const logText = screenText(await renderLogPanel(state))
    expect(logText).toContain('Хост отменил пиццу')
    expect(logText).toContain('Пересборка:')
  })
})
