import { describe, expect, it } from 'vitest'
import { occupiedCount } from '../../src/core'
import { apply, as, baseState, claimSlices, money } from '../helpers'
import {
  countOccurrences,
  renderBoard,
  renderFlavorPicker,
  renderLogPanel,
  renderMoneyPanel,
  screenText,
} from './screen'

describe('CASES №14: Глеб взял и передумал (release)', () => {
  it('release до CLOSE освобождает заявку, пересобирает доску, суммы и «Мои куски»', async () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 2)
    state = claimSlices(state, 'borya', 'margherita', 2)
    state = claimSlices(state, 'vera', 'margherita', 1)
    expect(state.gathering.pizzas).toHaveLength(2) // M5 = 4 + 1 одиночные половины

    state = claimSlices(state, 'gleb', 'margherita', 1)
    expect(state.gathering.pizzas).toHaveLength(1)
    expect(occupiedCount(state.gathering.pizzas[0]!)).toBe(6)
    expect(money(state).invoiceKopecks).toBe(69000 + 29000)

    const beforeBoard = await renderBoard(state)
    expect(screenText(beforeBoard)).toContain('6/8 · набрана')
    expect(beforeBoard).toContain('занят: Глеб (вы)')
    const beforePickerText = screenText(await renderFlavorPicker(state))
    expect(beforePickerText).toContain('моих кусков: 1')
    expect(beforePickerText).toContain('Мои куски')
    expect(beforePickerText).toContain('Освободить')

    const glebClaim = state.gathering.claims.find((claim) => claim.ownerId === 'gleb')!
    state = apply(as(state, 'gleb'), {
      type: 'RELEASE_CLAIM',
      claimId: glebClaim.id,
    })

    expect(state.gathering.claims.some((claim) => claim.ownerId === 'gleb')).toBe(false)
    expect(state.gathering.claims).toHaveLength(5)
    expect(state.gathering.pizzas).toHaveLength(2)
    expect(state.gathering.pizzas.every((pizza) => pizza.halfB === null)).toBe(true)
    expect(state.gathering.movedClaimIds).toHaveLength(1)
    expect(money(state).invoiceKopecks).toBe(0)
    expect(Object.values(money(state).persons).every((person) => person.exactKopecks === 0)).toBe(
      true,
    )

    const afterBoard = await renderBoard(state)
    const afterBoardText = screenText(afterBoard)
    expect(afterBoardText).toContain('4/8 · одиночная половина')
    expect(afterBoardText).toContain('1/8 · одиночная половина')
    expect(afterBoardText).not.toContain('Глеб')
    expect(countOccurrences(afterBoard, 'slice-seat--moved')).toBe(1)
    expect(afterBoardText).toContain('Одиночная половина без пары')

    const afterPickerText = screenText(await renderFlavorPicker(state))
    expect(afterPickerText).toContain('Вы ещё не взяли ни одного куска. Нажмите на вкус выше')
    expect(afterPickerText).not.toContain('моих кусков:')

    const logText = screenText(await renderLogPanel(state))
    expect(logText).toContain('Глеб: освобождён кусок «Маргарита»')
    expect(logText).toContain('Пересборка')

    const moneyText = screenText(await renderMoneyPanel(state))
    expect(moneyText).toContain('0,00 ₽')
  })
})
