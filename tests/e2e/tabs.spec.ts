import { expect, test } from '@playwright/test'
import {
  claimFlavor,
  collectClaimIds,
  openApp,
  readStoredState,
  switchActor,
} from './helpers'

test('d) две вкладки: BroadcastChannel, атомарные claim и каноническая доска', async ({
  context,
}) => {
  test.setTimeout(120_000)
  const pageA = await context.newPage()
  const pageB = await context.newPage()
  const errors: string[] = []
  pageA.on('pageerror', (error) => errors.push(`A: ${error.message}`))
  pageB.on('pageerror', (error) => errors.push(`B: ${error.message}`))

  await Promise.all([openApp(pageA), openApp(pageB)])

  // Вкладка A берёт кусок как Боря; вкладка B видит обновление через BroadcastChannel.
  await switchActor(pageA, 'borya')
  await claimFlavor(pageA, 'Маргарита', 1)
  await expect(pageB.locator('.slice-seat--claimed')).toHaveCount(1)
  await expect(pageB.locator('.flavor-picker__actor')).toContainText('Боря')

  // Вкладка B переключает персону на Аню и берёт кусок; вкладка A синхронизируется.
  await switchActor(pageB, 'anya')
  await claimFlavor(pageB, 'Маргарита', 1)
  await expect(pageA.locator('.slice-seat--claimed')).toHaveCount(2)
  await expect(pageB.locator('.slice-seat--claimed')).toHaveCount(2)

  // Одновременные claim из двух вкладок (одинаковый вкус) не теряются.
  const mushroomA = pageA.getByRole('button', {
    name: 'Взять кусок: Грибная',
    exact: true,
  })
  const mushroomB = pageB.getByRole('button', {
    name: 'Взять кусок: Грибная',
    exact: true,
  })
  await Promise.all([mushroomA.click(), mushroomB.click()])
  await expect
    .poll(async () => (await readStoredState(pageA)).gathering.claims.length)
    .toBe(4)
  await expect(pageA.locator('.slice-seat--claimed')).toHaveCount(4)
  await expect(pageB.locator('.slice-seat--claimed')).toHaveCount(4)

  const state = await readStoredState(pageA)
  expect(state.gathering.status).toBe('OPEN')
  expect(state.gathering.claims).toHaveLength(4)
  const owners = new Set(state.gathering.claims.map((claim) => claim.ownerId))
  expect(owners).toEqual(new Set(['borya', 'anya']))

  const { claimIds, sliceClaimIds, ownersByClaim } = collectClaimIds(state)
  expect(new Set(claimIds).size).toBe(4)
  expect(sliceClaimIds).toHaveLength(4)
  expect(new Set(sliceClaimIds).size).toBe(4)
  expect(new Set(sliceClaimIds)).toEqual(new Set(claimIds))
  for (const pizza of state.gathering.pizzas) {
    const seenOwnersOnPizza = new Set<number>()
    for (const slice of pizza.slices) {
      // У среза ровно один владелец (null или participantId) и согласованный claimId.
      expect(slice.ownerId === null ? null : typeof slice.ownerId).toBe(
        slice.ownerId === null ? null : 'string',
      )
      if (slice.ownerId === null) {
        expect(slice.claimId ?? null).toBeNull()
        continue
      }
      expect(typeof slice.claimId).toBe('string')
      expect(ownersByClaim.get(slice.claimId!)).toBe(slice.ownerId)
      expect(seenOwnersOnPizza.has(slice.index)).toBe(false)
      seenOwnersOnPizza.add(slice.index)
    }
  }

  // Каноническая упаковка спроса M2+Mu2 при равных долях и firstClaimAt:
  // id вкуса margherita < mushroom → p01 = M2, p02 = Mu2 (одиночные половины, срезы 4..5).
  expect(state.gathering.pizzas).toHaveLength(2)
  const p01 = state.gathering.pizzas[0]!
  const p02 = state.gathering.pizzas[1]!
  expect(p01.id).toBe('p01')
  expect(p01.halfA).toBe('margherita')
  expect(p01.halfB).toBeNull()
  expect(p01.status).toBe('ACTIVE')
  expect(p01.slices.filter((slice) => slice.ownerId !== null).map((slice) => slice.index)).toEqual([
    4, 5,
  ])
  expect(p01.slices[4]?.ownerId).toBe('anya')
  expect(p01.slices[5]?.ownerId).toBe('borya')
  expect(p02.id).toBe('p02')
  expect(p02.halfA).toBe('mushroom')
  expect(p02.halfB).toBeNull()
  expect(p02.status).toBe('ACTIVE')
  expect(p02.slices.filter((slice) => slice.ownerId !== null).map((slice) => slice.index)).toEqual([
    4, 5,
  ])
  expect(p02.slices[4]?.ownerId).toBe('anya')
  expect(p02.slices[5]?.ownerId).toBe('anya')
  const mushroomClaimIds = state.gathering.claims
    .filter((claim) => claim.flavor === 'mushroom')
    .map((claim) => claim.id)
    .sort()
  expect([p02.slices[4]?.claimId, p02.slices[5]?.claimId]).toEqual(mushroomClaimIds)

  const occupiedSlices = state.gathering.pizzas.flatMap((pizza) =>
    pizza.slices.filter((slice) => slice.ownerId !== null),
  )
  expect(occupiedSlices).toHaveLength(4)
  expect(errors).toEqual([])
})
