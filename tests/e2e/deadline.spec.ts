import { expect, test } from '@playwright/test'
import {
  openApp,
  readStoredState,
  reloadWithoutTicking,
  writeStoredState,
} from './helpers'

test('c1) момент дедлайна: клик отклонён тостом «Сбор уже закрыт», сбор закрылся', async ({
  page,
}) => {
  await openApp(page)
  const state = await readStoredState(page)
  expect(state.gathering.status).toBe('OPEN')
  state.now = state.gathering.deadline
  await writeStoredState(page, state)
  await reloadWithoutTicking(page)
  await expect(page.locator('.status-detail')).toContainText('Дедлайн наступил')

  const flavorButton = page.getByRole('button', {
    name: 'Взять кусок: Маргарита',
    exact: true,
  })
  await expect(flavorButton).toBeEnabled()
  await flavorButton.click()

  await expect(page.locator('.toast')).toContainText('Сбор уже закрыт')
  const banner = page.locator('.result-banner')
  await expect(banner).toBeVisible()
  await expect(banner).toContainText('Сбор закрыт — заказ не состоялся')
  await expect(banner).toContainText('закрыт по дедлайну')
  await expect(page.locator('.flavor-picker__notice')).toContainText(
    'Сбор закрыт — новые куски не добавить.',
  )
  await expect(
    page.locator('.time-control__buttons button', { hasText: '−5 мин' }),
  ).toBeDisabled()

  const closed = await readStoredState(page)
  expect(closed.gathering.status).toBe('CLOSED_NO_ORDER')
  expect(closed.gathering.closeReason).toBe('deadline')
  expect(closed.gathering.claims).toHaveLength(0)
})

test('c2) «К дедлайну» закрывает видимо; после closed «−5 мин» disabled', async ({
  page,
}) => {
  await openApp(page)
  const openState = await readStoredState(page)
  const deadline = openState.gathering.deadline
  const minusFive = page.locator('.time-control__buttons button', { hasText: '−5 мин' })
  await expect(minusFive).toBeEnabled()

  await page.getByRole('button', { name: 'К дедлайну', exact: true }).click()
  const banner = page.locator('.result-banner')
  await expect(banner).toBeVisible()
  await expect(banner).toContainText('Сбор закрыт')
  await expect(banner).toContainText('закрыт по дедлайну')
  await expect(page.locator('.status-pill')).toContainText('Сбор закрыт')
  await expect(minusFive).toBeDisabled()

  await page.getByRole('button', { name: '+1 мин', exact: true }).click()
  await expect
    .poll(async () => (await readStoredState(page)).now)
    .toBe(deadline + 60000)
  await expect(banner).toBeVisible()
  await expect(page.locator('.status-pill')).toContainText('Сбор закрыт')
  await expect(minusFive).toBeDisabled()

  const closed = await readStoredState(page)
  expect(closed.gathering.status).toBe('CLOSED_NO_ORDER')
  expect(closed.gathering.closeReason).toBe('deadline')
  expect(closed.now).toBe(deadline + 60000)
})
