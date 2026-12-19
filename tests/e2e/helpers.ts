import { expect, type Page } from '@playwright/test'
import type { AppState } from '../../src/core/types'

export async function openApp(page: Page): Promise<void> {
  await page.goto('/')
  await expect(page.locator('.app')).toBeVisible()
}

export async function readStoredState(page: Page): Promise<AppState> {
  return page.evaluate(
    () =>
      new Promise<AppState>((resolve, reject) => {
        const request = indexedDB.open('kusok', 1)
        request.onerror = () => reject(request.error ?? new Error('IDB open error'))
        request.onsuccess = () => {
          const db = request.result
          try {
            const tx = db.transaction('state', 'readonly')
            const get = tx.objectStore('state').get('app')
            get.onerror = () => reject(get.error ?? new Error('IDB get error'))
            get.onsuccess = () => {
              db.close()
              resolve(get.result as AppState)
            }
          } catch (error) {
            db.close()
            reject(error)
          }
        }
      }),
  )
}

export async function writeStoredState(page: Page, state: AppState): Promise<void> {
  await page.evaluate(
    (nextState) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('kusok', 1)
        request.onerror = () => reject(request.error ?? new Error('IDB open error'))
        request.onsuccess = () => {
          const db = request.result
          try {
            const tx = db.transaction('state', 'readwrite')
            tx.objectStore('state').put(nextState, 'app')
            tx.oncomplete = () => {
              db.close()
              resolve()
            }
            tx.onerror = () => {
              db.close()
              reject(tx.error ?? new Error('IDB tx error'))
            }
            tx.onabort = () => {
              db.close()
              reject(tx.error ?? new Error('IDB tx abort'))
            }
          } catch (error) {
            db.close()
            reject(error)
          }
        }
      }),
    state,
  )
}

export async function reloadWithoutTicking(page: Page): Promise<void> {
  // BroadcastChannel заставляет приложение перечитать состояние из IDB без TICK.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const channel = new BroadcastChannel('kusok-sync')
        channel.postMessage({ type: 'state-updated' })
        setTimeout(() => {
          channel.close()
          resolve()
        }, 50)
      }),
  )
}

export async function switchActor(page: Page, actorId: string): Promise<void> {
  const select = page.locator('.actor-switch select')
  await select.selectOption(actorId)
  await expect(select).toHaveValue(actorId)
}

async function currentMySlices(page: Page): Promise<number> {
  const count = page.locator('.flavor-picker__count')
  if ((await count.count()) === 0) return 0
  const text = await count.innerText()
  const match = /моих кусков:\s*(\d+)/.exec(text)
  return match ? Number(match[1]) : 0
}

export async function claimFlavor(page: Page, flavorName: string, times = 1): Promise<void> {
  const button = page.getByRole('button', {
    name: `Взять кусок: ${flavorName}`,
    exact: true,
  })
  let expected = await currentMySlices(page)
  for (let index = 0; index < times; index += 1) {
    await button.click()
    expected += 1
    await expect(page.locator('.flavor-picker__count')).toHaveText(`моих кусков: ${expected}`)
  }
}

export function collectClaimIds(state: AppState): {
  claimIds: string[]
  sliceClaimIds: string[]
  ownersByClaim: Map<string, string>
} {
  const claimIds = state.gathering.claims.map((claim) => claim.id)
  const ownersByClaim = new Map(state.gathering.claims.map((claim) => [claim.id, claim.ownerId]))
  const sliceClaimIds: string[] = []
  for (const pizza of state.gathering.pizzas) {
    for (const slice of pizza.slices) {
      if (slice.claimId) sliceClaimIds.push(slice.claimId)
    }
  }
  return { claimIds, sliceClaimIds, ownersByClaim }
}
