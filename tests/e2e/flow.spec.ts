import { expect, test } from '@playwright/test'
import { claimFlavor, openApp, readStoredState, switchActor } from './helpers'

test('b) перезагрузка посреди сбора сохраняет доску и суммы', async ({ page }) => {
  await openApp(page)
  await claimFlavor(page, 'Маргарита', 2)
  await expect(page.locator('.pizza-card')).toHaveCount(1)
  await expect(page.locator('.pizza-card .pizza-meta__line--primary')).toContainText(
    '2/8 · одиночная половина',
  )

  const beforeBoard = await page.locator('.pizza-grid').innerText()
  const beforeMoney = await page.locator('.money-totals').innerText()
  const beforeMy = await page.locator('.flavor-picker__count').innerText()

  await page.reload()
  await expect(page.locator('.app')).toBeVisible()
  await expect(page.locator('.pizza-card')).toHaveCount(1)
  await expect(page.locator('.flavor-picker__count')).toHaveText(beforeMy)
  expect(await page.locator('.pizza-grid').innerText()).toBe(beforeBoard)
  expect(await page.locator('.money-totals').innerText()).toBe(beforeMoney)

  const state = await readStoredState(page)
  expect(state.gathering.status).toBe('OPEN')
  expect(state.gathering.claims).toHaveLength(2)
  expect(
    state.gathering.claims.every(
      (claim) => claim.ownerId === 'anya' && claim.flavor === 'margherita',
    ),
  ).toBe(true)
  expect(state.gathering.pizzas).toHaveLength(1)
  expect(state.gathering.pizzas[0]?.id).toBe('p01')
})

test('e) пустой сбор: закрытие досрочно → CLOSED_NO_ORDER, все 0 ₽, копилка не тронута', async ({
  page,
}) => {
  await openApp(page)
  await expect(page.locator('.bank-box summary')).toContainText('Копилка офиса: 0,00 ₽')
  await page.getByRole('button', { name: 'Закрыть сбор досрочно' }).click()
  await page.getByRole('button', { name: 'Да, закрыть' }).click()

  const banner = page.locator('.result-banner')
  await expect(banner).toBeVisible()
  await expect(banner).toContainText('Сбор закрыт — заказ не состоялся')
  await expect(banner).toContainText('Ни одна пицца не набрала 6 кусков')
  await expect(page.locator('.money-panel')).toContainText('Заказ не состоялся')
  await expect(page.locator('.money-panel')).toContainText(
    'все должны 0 ₽ · доставка 0 ₽ · копилка не тронута',
  )
  await expect(page.locator('.bank-box summary')).toContainText('Копилка офиса: 0,00 ₽')

  const state = await readStoredState(page)
  expect(state.gathering.status).toBe('CLOSED_NO_ORDER')
  expect(state.gathering.result?.message).toContain('Ни одна пицца не набрала 6 кусков')
  expect(state.gathering.result?.money.invoiceKopecks).toBe(0)
  expect(state.gathering.result?.money.deliveryTotalKopecks).toBe(0)
  expect(state.gathering.result?.money.bankContributionKopecks).toBe(0)
  expect(
    Object.values(state.gathering.result?.money.persons ?? {}).every(
      (person) => person.payableKopecks === 0,
    ),
  ).toBe(true)
  expect(state.bank.totalKopecks).toBe(0)
  expect(state.bank.contributions).toHaveLength(0)
})

test('f) меньше 3 едоков: 2 человека набрали 6 кусков → NO_ORDER, все 0 ₽', async ({
  page,
}) => {
  await openApp(page)
  await claimFlavor(page, 'Маргарита', 3)
  await switchActor(page, 'borya')
  await claimFlavor(page, 'Маргарита', 3)
  await expect(page.locator('.pizza-card')).toHaveCount(1)
  await expect(page.locator('.pizza-card .pizza-meta__line--primary')).toContainText(
    '6/8 · набрана',
  )

  await switchActor(page, 'anya')
  await page.getByRole('button', { name: 'Закрыть сбор досрочно' }).click()
  await page.getByRole('button', { name: 'Да, закрыть' }).click()

  const banner = page.locator('.result-banner')
  await expect(banner).toBeVisible()
  await expect(banner).toContainText('Сбор закрыт — заказ не состоялся')
  await expect(banner).toContainText('Не набралось 3 участников')
  await expect(page.locator('.money-panel')).toContainText(
    'все должны 0 ₽ · доставка 0 ₽ · копилка не тронута',
  )
  await expect(page.locator('.pizza-card')).toContainText('Заказ не состоялся')

  const state = await readStoredState(page)
  expect(state.gathering.status).toBe('CLOSED_NO_ORDER')
  expect(state.gathering.result?.message).toBe(
    'Не набралось 3 участников — договаривайтесь лично',
  )
  expect(state.gathering.pizzas[0]?.status).toBe('CANCELLED')
  expect(state.gathering.pizzas[0]?.cancelReason).toBe('no_order')
  expect(
    Object.values(state.gathering.result?.money.persons ?? {}).every(
      (person) => person.payableKopecks === 0,
    ),
  ).toBe(true)
  expect(state.bank.totalKopecks).toBe(0)
})
