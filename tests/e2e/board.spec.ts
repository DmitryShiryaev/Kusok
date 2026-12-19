import { expect, test } from '@playwright/test'
import { claimFlavor, openApp } from './helpers'

test('a) 30 участников и 6 пицц: вёрстка, 44px-зоны и владельцы', async ({ page }) => {
  test.setTimeout(180_000)
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))

  await openApp(page)

  const nameInput = page.getByLabel('Имя нового участника')
  for (let index = 1; index <= 18; index += 1) {
    await nameInput.fill(`Участник ${index}`)
    await page.getByRole('button', { name: 'Добавить', exact: true }).click()
    await expect(page.locator('.host-count')).toHaveText(`${12 + index}/30`)
  }
  await expect(page.locator('.host-count')).toHaveText('30/30')

  const flavors = [
    'Маргарита',
    'Пепперони',
    'Грибная',
    'Цыплёнок барбекю',
    'Четыре сыра',
    'Гавайская',
  ]
  for (const flavor of flavors) {
    await claimFlavor(page, flavor, 8)
  }

  const cards = page.locator('.pizza-card')
  await expect(cards).toHaveCount(6)
  expect(await cards.count()).toBeGreaterThanOrEqual(6)
  await expect(page.locator('.slice-seat')).toHaveCount(48)

  const metrics = await page.evaluate(() => ({
    doc: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    width: window.innerWidth,
  }))
  expect(metrics.doc).toBeLessThanOrEqual(metrics.width + 1)
  expect(metrics.body).toBeLessThanOrEqual(metrics.width + 1)

  const cardCount = await cards.count()
  for (let cardIndex = 0; cardIndex < cardCount; cardIndex += 1) {
    const boxes = await cards
      .nth(cardIndex)
      .locator('.slice-seat')
      .evaluateAll((elements) =>
        elements.map((element) => {
          const rect = element.getBoundingClientRect()
          return {
            width: rect.width,
            height: rect.height,
            cx: rect.left + rect.width / 2,
            cy: rect.top + rect.height / 2,
          }
        }),
      )
    expect(boxes).toHaveLength(8)
    for (const box of boxes) {
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.height).toBeGreaterThanOrEqual(44)
    }
    // Круглые зоны соседних (и любых) мест не перекрываются: центры ≥ 44px.
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const distance = Math.hypot(
          boxes[i]!.cx - boxes[j]!.cx,
          boxes[i]!.cy - boxes[j]!.cy,
        )
        expect(distance).toBeGreaterThanOrEqual(44)
      }
    }
  }

  const claimedSeats = page.locator('.slice-seat--claimed')
  await expect(claimedSeats).toHaveCount(48)
  const seatInfo = await page.locator('.slice-seat').evaluateAll((elements) =>
    elements.map((element) => ({
      aria: element.getAttribute('aria-label') ?? '',
      initials: element.querySelector('.slice-seat__initials')?.textContent?.trim() ?? '',
    })),
  )
  expect(seatInfo).toHaveLength(48)
  for (const seat of seatInfo) {
    expect(seat.aria).toContain('занят:')
    expect(seat.initials.length).toBeGreaterThan(0)
  }

  await expect(page.locator('.host-count')).toHaveText('30/30')
  expect(pageErrors).toEqual([])
})
