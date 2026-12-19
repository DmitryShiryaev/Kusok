import { describe, expect, it } from 'vitest'
import { as, baseState, claimSlices, tryReduce } from '../helpers'
import {
  countOccurrences,
  renderBoard,
  renderLogPanel,
  screenText,
} from './screen'

describe('CASES №7: хост отменяет активную пиццу', () => {
  it('заявки пиццы освобождаются, доска пересобирается, в логе отмена', async () => {
    let state = baseState()
    state = claimSlices(state, 'anya', 'margherita', 8)
    state = claimSlices(state, 'borya', 'pepperoni', 4)
    expect(state.gathering.pizzas).toHaveLength(2)
    const p02 = state.gathering.pizzas.find((pizza) => pizza.id === 'p02')!
    expect(p02.halfA).toBe('pepperoni')
    expect(p02.halfB).toBeNull()

    // Хост видит кнопки отмены пицц и предупреждение о пересборке.
    const hostView = as(state, state.hostId)
    const beforeHtml = await renderBoard(hostView)
    const beforeText = screenText(beforeHtml)
    expect(countOccurrences(beforeHtml, 'data-pizza-id=')).toBe(2)
    expect(beforeText).toContain('Вкусы и упаковку назначает система.')
    expect(countOccurrences(beforeText, 'Отменить пиццу')).toBe(2)

    const result = tryReduce(as(state, state.hostId), {
      type: 'CANCEL_PIZZA',
      pizzaId: 'p02',
    })
    expect(result.error).toBeUndefined()
    state = result.state
    expect(state.gathering.claims.every((claim) => claim.flavor !== 'pepperoni')).toBe(true)
    expect(state.gathering.claims).toHaveLength(8)
    expect(state.gathering.pizzas).toHaveLength(1)
    expect(state.gathering.pizzas[0]?.halfA).toBe('margherita')
    expect(state.gathering.pizzas[0]?.halfB).toBe('margherita')
    const hostLog = state.gathering.log.find(
      (entry) => entry.kind === 'host' && entry.text.includes('Хост отменил пиццу'),
    )
    expect(hostLog?.text).toContain('освобождено кусков: 4')

    const afterHtml = await renderBoard(as(state, state.hostId))
    const afterText = screenText(afterHtml)
    expect(countOccurrences(afterHtml, 'data-pizza-id=')).toBe(1)
    expect(afterText).not.toContain('Пепперони')
    expect(countOccurrences(afterText, 'Отменить пиццу')).toBe(1)

    const logText = screenText(await renderLogPanel(state))
    expect(logText).toContain('Хост отменил пиццу')
    expect(logText).toContain('освобождено кусков: 4')
  })
})
