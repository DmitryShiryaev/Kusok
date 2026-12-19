import {
  DELIVERY_FEE_KOPECKS,
  MENU,
  MIN_SLICES_TO_ORDER,
  compareIds,
  getMenuPizza,
  occupiedCount,
  sliceFlavorId,
  validateFlavors,
} from './menu'
import { calculateMoney } from './money'
import { computeFirstClaimAt, packPizzas } from './packing'
import type {
  AppState,
  Claim,
  MoneyBreakdown,
  Pizza,
  Slice,
} from './types'

function fail(message: string): never {
  throw new Error(`Инварианты состояния нарушены: ${message}`)
}

function assertInt(value: number, label: string): void {
  if (!Number.isInteger(value)) fail(`${label} должен быть целым числом копеек, получено ${value}`)
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== typeof b || a === null || b === null) return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    for (let index = 0; index < a.length; index += 1) {
      if (!deepEqual(a[index], b[index])) return false
    }
    return true
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const left = a as Record<string, unknown>
    const right = b as Record<string, unknown>
    const leftKeys = Object.keys(left)
    const rightKeys = Object.keys(right)
    if (leftKeys.length !== rightKeys.length) return false
    for (const key of leftKeys) {
      if (!Object.prototype.hasOwnProperty.call(right, key)) return false
      if (!deepEqual(left[key], right[key])) return false
    }
    return true
  }
  return false
}

function sliceClaimId(slice: Slice): string | null {
  return slice.claimId ?? null
}

function checkMoneyInvariants(money: MoneyBreakdown, label: string): void {
  assertInt(money.subtotalKopecks, `${label}.subtotalKopecks`)
  assertInt(money.discountPercent, `${label}.discountPercent`)
  assertInt(money.discountKopecks, `${label}.discountKopecks`)
  assertInt(money.pizzasAfterDiscountKopecks, `${label}.pizzasAfterDiscountKopecks`)
  assertInt(money.deliveryTotalKopecks, `${label}.deliveryTotalKopecks`)
  assertInt(money.invoiceKopecks, `${label}.invoiceKopecks`)
  assertInt(money.sumPayableKopecks, `${label}.sumPayableKopecks`)
  assertInt(money.bankContributionKopecks, `${label}.bankContributionKopecks`)

  for (const [personId, share] of Object.entries(money.deliveryByPerson)) {
    assertInt(share, `${label}.deliveryByPerson.${personId}`)
  }

  let sumCharges = 0
  for (const [pizzaId, info] of Object.entries(money.pizzas)) {
    assertInt(info.totalKopecks, `${label}.pizzas.${pizzaId}.totalKopecks`)
    assertInt(info.discountedKopecks, `${label}.pizzas.${pizzaId}.discountedKopecks`)
    assertInt(info.occupied, `${label}.pizzas.${pizzaId}.occupied`)
    for (const [flavor, base] of Object.entries(info.baseSliceKopecks)) {
      assertInt(base, `${label}.pizzas.${pizzaId}.baseSliceKopecks.${flavor}`)
    }
    for (const charge of info.sliceCharges) {
      assertInt(charge.baseKopecks, `${label}.pizzas.${pizzaId}.slice.${charge.sliceId}.base`)
      assertInt(
        charge.chargedKopecks,
        `${label}.pizzas.${pizzaId}.slice.${charge.sliceId}.charged`,
      )
      sumCharges += charge.chargedKopecks
    }
  }

  let sumExact = 0
  let sumPayable = 0
  let sumContribution = 0
  for (const [personId, person] of Object.entries(money.persons)) {
    assertInt(person.pizzaKopecks, `${label}.persons.${personId}.pizzaKopecks`)
    assertInt(person.deliveryKopecks, `${label}.persons.${personId}.deliveryKopecks`)
    assertInt(person.exactKopecks, `${label}.persons.${personId}.exactKopecks`)
    assertInt(person.payableKopecks, `${label}.persons.${personId}.payableKopecks`)
    assertInt(person.contributionKopecks, `${label}.persons.${personId}.contributionKopecks`)

    if (person.exactKopecks === 0) {
      if (person.payableKopecks !== 0) {
        fail(`${label}: у ${personId} exact=0, но payable=${person.payableKopecks}`)
      }
    } else {
      if (person.payableKopecks < person.exactKopecks) {
        fail(
          `${label}: у ${personId} payable=${person.payableKopecks} < exact=${person.exactKopecks}`,
        )
      }
      if (person.payableKopecks - person.exactKopecks >= 100) {
        fail(
          `${label}: у ${personId} избыток ${person.payableKopecks - person.exactKopecks} коп. >= 100`,
        )
      }
    }
    if (person.contributionKopecks !== person.payableKopecks - person.exactKopecks) {
      fail(`${label}: у ${personId} contribution не равен payable − exact`)
    }
    if (person.contributionKopecks < 0) {
      fail(`${label}: у ${personId} отрицательный взнос ${person.contributionKopecks}`)
    }

    sumExact += person.exactKopecks
    sumPayable += person.payableKopecks
    sumContribution += person.contributionKopecks
  }

  if (sumExact !== money.invoiceKopecks) {
    fail(`${label}: Σ exact ${sumExact} != invoice ${money.invoiceKopecks}`)
  }
  if (sumPayable !== money.invoiceKopecks + money.bankContributionKopecks) {
    fail(
      `${label}: Σ payable ${sumPayable} != invoice ${money.invoiceKopecks} + bank ${money.bankContributionKopecks}`,
    )
  }
  if (sumContribution !== money.bankContributionKopecks) {
    fail(`${label}: Σ contribution ${sumContribution} != bank ${money.bankContributionKopecks}`)
  }
  if (money.bankContributionKopecks < 0) {
    fail(`${label}: bankContributionKopecks < 0`)
  }
  if (sumCharges !== money.pizzasAfterDiscountKopecks) {
    fail(
      `${label}: Σ slice charges ${sumCharges} != pizzasAfterDiscount ${money.pizzasAfterDiscountKopecks}`,
    )
  }
  if (money.sumPayableKopecks !== sumPayable) {
    fail(`${label}: sumPayableKopecks ${money.sumPayableKopecks} != Σ payable ${sumPayable}`)
  }
  // D11: доставка 290 ₽ на заказ целиком (0 ₽, если заказ пуст), а не на пиццу.
  const expectedDelivery = money.orderedPizzaIds.length > 0 ? DELIVERY_FEE_KOPECKS : 0
  if (money.deliveryTotalKopecks !== expectedDelivery) {
    fail(
      `${label}: deliveryTotal ${money.deliveryTotalKopecks} != ${expectedDelivery} (доставка 290₽ на непустой заказ, D11)`,
    )
  }
}

function normalizedSlices(pizza: Pizza): Array<{ index: number; ownerId: string | null; claimId: string | null }> {
  return pizza.slices.map((slice) => ({
    index: slice.index,
    ownerId: slice.ownerId,
    claimId: sliceClaimId(slice),
  }))
}

export function assertInvariants(state: AppState): void {
  if (!state || typeof state !== 'object') fail('state отсутствует')

  const { participants, gathering, bank } = state

  // Ростер и участники.
  if (!Array.isArray(participants)) fail('participants не массив')
  if (participants.length < 3 || participants.length > 30) {
    fail(`ростер ${participants.length}, ожидается 3–30`)
  }
  const personIds = new Set<string>()
  for (const person of participants) {
    if (typeof person.id !== 'string' || person.id.length === 0) fail('участник без id')
    if (personIds.has(person.id)) fail(`дублирующийся id участника: ${person.id}`)
    personIds.add(person.id)
    if (person.status !== 'ACTIVE' && person.status !== 'LEFT') {
      fail(`некорректный статус участника ${person.id}: ${String(person.status)}`)
    }
  }
  if (!personIds.has(state.actorId)) fail(`actorId ${state.actorId} отсутствует в ростере`)
  if (!personIds.has(state.hostId)) fail(`hostId ${state.hostId} отсутствует в ростере`)

  // Заявки спроса и firstClaimAt.
  if (!Array.isArray(gathering.claims)) fail('gathering.claims не массив')
  const claimIds = new Set<string>()
  const claimsById = new Map<string, Claim>()
  for (const claim of gathering.claims) {
    if (typeof claim.id !== 'string' || claim.id.length === 0) fail('заявка без id')
    if (claimIds.has(claim.id)) fail(`дублирующийся claimId: ${claim.id}`)
    claimIds.add(claim.id)
    claimsById.set(claim.id, claim)
    if (!personIds.has(claim.ownerId)) {
      fail(`заявка ${claim.id} принадлежит неизвестному участнику ${claim.ownerId}`)
    }
    if (!getMenuPizza(claim.flavor)) {
      fail(`заявка ${claim.id} ссылается на неизвестный вкус ${claim.flavor}`)
    }
    if (!Number.isFinite(claim.claimedAt)) fail(`заявка ${claim.id} без корректного claimedAt`)
  }
  const expectedFirstClaimAt = computeFirstClaimAt(gathering.claims)
  const storedFirstClaimAt = gathering.firstClaimAt ?? {}
  const expectedKeys = Object.keys(expectedFirstClaimAt)
  const storedKeys = Object.keys(storedFirstClaimAt)
  if (expectedKeys.length !== storedKeys.length) {
    fail(
      `firstClaimAt содержит ключи [${storedKeys.join(', ')}], ожидалось [${expectedKeys.join(', ')}]`,
    )
  }
  for (const flavor of expectedKeys) {
    if (storedFirstClaimAt[flavor] !== expectedFirstClaimAt[flavor]) {
      fail(
        `firstClaimAt[${flavor}] = ${String(storedFirstClaimAt[flavor])}, ожидалось ${expectedFirstClaimAt[flavor]}`,
      )
    }
  }

  // Пиццы и срезы (общая форма).
  if (!Array.isArray(gathering.pizzas)) fail('gathering.pizzas не массив')
  const pizzaIds = new Set<string>()
  const placedClaims = new Map<
    string,
    { ownerId: string; flavor: string; pizzaId: string; sliceIndex: number }
  >()
  for (const pizza of gathering.pizzas) {
    if (typeof pizza.id !== 'string' || pizza.id.length === 0) fail('пицца без id')
    if (pizzaIds.has(pizza.id)) fail(`дублирующийся id пиццы: ${pizza.id}`)
    pizzaIds.add(pizza.id)

    const flavors = validateFlavors(pizza.halfA, pizza.halfB, MENU)
    if (!flavors.ok) fail(`пицца ${pizza.id}: ${flavors.error}`)
    if (pizza.halfA === null) fail(`пицца ${pizza.id}: halfA не может быть null`)
    if (pizza.halfB === null) {
      // Одиночная половина: вторая половина (правая, срезы 0..3) обязана быть пустой.
      const rightFlavor = getMenuPizza(pizza.halfA)
      if (!rightFlavor) fail(`пицца ${pizza.id}: неизвестный вкус ${pizza.halfA}`)
      if (!rightFlavor.half_allowed) {
        fail(`пицца ${pizza.id}: ${pizza.halfA} нельзя половинкой (только целиком)`)
      }
    }
    if (!Array.isArray(pizza.slices) || pizza.slices.length !== 8) {
      fail(`пицца ${pizza.id}: должно быть ровно 8 срезов`)
    }
    const seenIndices = new Set<number>()
    for (const slice of pizza.slices) {
      if (!Number.isInteger(slice.index) || slice.index < 0 || slice.index > 7) {
        fail(`пицца ${pizza.id}: некорректный индекс среза ${String(slice.index)}`)
      }
      if (seenIndices.has(slice.index)) fail(`пицца ${pizza.id}: дублирующийся срез ${slice.index}`)
      seenIndices.add(slice.index)

      const claimId = sliceClaimId(slice)
      if (slice.ownerId !== null && !personIds.has(slice.ownerId)) {
        fail(`пицца ${pizza.id}, срез ${slice.index}: неизвестный владелец ${slice.ownerId}`)
      }
      if (slice.ownerId === null && claimId !== null) {
        fail(`пицца ${pizza.id}, срез ${slice.index}: claimId без владельца`)
      }
      if (slice.ownerId !== null && claimId === null) {
        fail(`пицца ${pizza.id}, срез ${slice.index}: владелец без claimId`)
      }
      if (slice.index < 4 && pizza.halfB === null) {
        if (slice.ownerId !== null || claimId !== null) {
          fail(`пицца ${pizza.id}, срез ${slice.index}: пустая правая половина заполнена`)
        }
      }
      const flavor = sliceFlavorId(pizza, slice.index)
      if (slice.ownerId !== null && !flavor) {
        fail(`пицца ${pizza.id}, срез ${slice.index}: владелец на пустой половине`)
      }
      if (slice.ownerId !== null && claimId !== null && flavor) {
        if (placedClaims.has(claimId)) {
          fail(`claimId ${claimId} встречается на доске более одного раза`)
        }
        placedClaims.set(claimId, {
          ownerId: slice.ownerId,
          flavor,
          pizzaId: pizza.id,
          sliceIndex: slice.index,
        })
        const claim = claimsById.get(claimId)
        if (!claim) {
          fail(`пицца ${pizza.id}, срез ${slice.index}: claimId ${claimId} отсутствует в claims`)
        }
        if (claim.ownerId !== slice.ownerId) {
          fail(
            `пицца ${pizza.id}, срез ${slice.index}: владелец среза ${slice.ownerId} != владелец заявки ${claim.ownerId}`,
          )
        }
        if (claim.flavor !== flavor) {
          fail(
            `пицца ${pizza.id}, срез ${slice.index}: вкус среза ${flavor} != вкус заявки ${claim.flavor}`,
          )
        }
      }
    }
    for (let index = 0; index < 8; index += 1) {
      if (!seenIndices.has(index)) fail(`пицца ${pizza.id}: отсутствует срез ${index}`)
    }
    for (let index = 0; index < 8; index += 1) {
      if (pizza.slices[index]?.index !== index) {
        fail(`пицца ${pizza.id}: срезы должны идти по порядку 0..7`)
      }
    }
  }

  const { status } = gathering
  if (status !== 'OPEN' && status !== 'CLOSED_ORDER' && status !== 'CLOSED_NO_ORDER') {
    fail(`некорректный статус сбора: ${String(status)}`)
  }

  if (status === 'OPEN') {
    for (const pizza of gathering.pizzas) {
      if (pizza.status !== 'ACTIVE') {
        fail(`OPEN-сбор: пицца ${pizza.id} имеет статус ${pizza.status}`)
      }
      if (occupiedCount(pizza) < 1) {
        fail(`OPEN-сбор: активная пицца ${pizza.id} пуста (0/8)`)
      }
    }
    for (const claimId of gathering.movedClaimIds) {
      if (!claimIds.has(claimId)) {
        fail(`movedClaimIds содержит неизвестный claimId ${claimId}`)
      }
    }
    for (const person of participants) {
      if (person.status !== 'LEFT') continue
      if (gathering.claims.some((claim) => claim.ownerId === person.id)) {
        fail(`LEFT-участник ${person.id} имеет claims в OPEN-сборе`)
      }
      if (
        gathering.pizzas.some((pizza) =>
          pizza.slices.some((slice) => slice.ownerId === person.id),
        )
      ) {
        fail(`LEFT-участник ${person.id} владеет куском в OPEN-сборе`)
      }
    }
    if (placedClaims.size !== gathering.claims.length) {
      fail(
        `OPEN-сбор: размещено заявок ${placedClaims.size}, а в claims ${gathering.claims.length}`,
      )
    }
    for (const claim of gathering.claims) {
      if (!placedClaims.has(claim.id)) {
        fail(`OPEN-сбор: заявка ${claim.id} не размещена на пиццах`)
      }
    }
    const expected = packPizzas(gathering.claims, expectedFirstClaimAt, MENU)
    if (expected.length !== gathering.pizzas.length) {
      fail(
        `OPEN-сбор: доска не каноническая (пицц ${gathering.pizzas.length}, packPizzas даёт ${expected.length})`,
      )
    }
    for (let index = 0; index < expected.length; index += 1) {
      const actualPizza = gathering.pizzas[index] as Pizza
      const expectedPizza = expected[index] as Pizza
      if (
        actualPizza.id !== expectedPizza.id ||
        actualPizza.halfA !== expectedPizza.halfA ||
        actualPizza.halfB !== expectedPizza.halfB ||
        actualPizza.status !== 'ACTIVE' ||
        !deepEqual(normalizedSlices(actualPizza), normalizedSlices(expectedPizza))
      ) {
        fail(
          `OPEN-сбор: пицца ${actualPizza.id} не совпадает с канонической упаковкой packPizzas`,
        )
      }
    }
    const liveMoney = calculateMoney(state)
    checkMoneyInvariants(liveMoney, 'OPEN money')
  } else {
    // Закрытый сбор.
    if (gathering.closedAt === null || !Number.isFinite(gathering.closedAt)) {
      fail(`${status}: closedAt должен быть числом`)
    }
    if (!gathering.result) fail(`${status}: result отсутствует`)
    if (gathering.result.status !== status) {
      fail(`result.status ${gathering.result.status} != статус сбора ${status}`)
    }
    for (const pizza of gathering.pizzas) {
      if (pizza.status === 'ACTIVE') {
        fail(`${status}: на закрытом сборе осталась ACTIVE-пицца ${pizza.id}`)
      }
      if (pizza.status === 'CANCELLED') {
        if (occupiedCount(pizza) !== 0) {
          fail(`CANCELLED-пицца ${pizza.id} имеет занятые куски`)
        }
        for (const slice of pizza.slices) {
          if (slice.ownerId !== null || sliceClaimId(slice) !== null) {
            fail(`CANCELLED-пицца ${pizza.id}: срез ${slice.index} не освобождён`)
          }
        }
        if (pizza.cancelReason !== 'underfilled' && pizza.cancelReason !== 'no_order') {
          fail(
            `CANCELLED-пицца ${pizza.id}: некорректная причина ${String(pizza.cancelReason)}`,
          )
        }
      }
      if (pizza.status === 'ORDERED') {
        if (status !== 'CLOSED_ORDER') {
          fail(`${status}: ORDERED-пицца ${pizza.id} допустима только при CLOSED_ORDER`)
        }
        if (occupiedCount(pizza) < MIN_SLICES_TO_ORDER) {
          fail(
            `ORDERED-пицца ${pizza.id} занята ${occupiedCount(pizza)}/${'8'} < ${MIN_SLICES_TO_ORDER}`,
          )
        }
        if (pizza.halfA === null || pizza.halfB === null) {
          fail(`ORDERED-пицца ${pizza.id} должна иметь обе половины (или быть гавайской целиком)`)
        }
        for (const slice of pizza.slices) {
          if (slice.ownerId !== null && !sliceClaimId(slice)) {
            fail(`ORDERED-пицца ${pizza.id}: занятый срез ${slice.index} без claimId`)
          }
        }
      }
      if (pizza.status !== 'CANCELLED' && pizza.status !== 'ORDERED') {
        fail(`${status}: недопустимый статус пиццы ${pizza.id}: ${String(pizza.status)}`)
      }
    }

    // claims в закрытом состоянии ровно соответствуют ORDERED-срезам.
    const orderedPlaced = new Map<
      string,
      { ownerId: string; flavor: string }
    >()
    for (const pizza of gathering.pizzas) {
      if (pizza.status !== 'ORDERED') continue
      for (const slice of pizza.slices) {
        if (slice.ownerId === null) continue
        const claimId = sliceClaimId(slice)
        const flavor = sliceFlavorId(pizza, slice.index)
        if (!claimId || !flavor) {
          fail(`ORDERED-пицца ${pizza.id}: срез ${slice.index} без claimId/вкуса`)
        }
        if (orderedPlaced.has(claimId)) {
          fail(`claimId ${claimId} встречается на ORDERED-доске дважды`)
        }
        orderedPlaced.set(claimId, { ownerId: slice.ownerId, flavor })
      }
    }
    if (orderedPlaced.size !== gathering.claims.length) {
      fail(
        `${status}: claims (${gathering.claims.length}) не совпадают с занятыми ORDERED-срезами (${orderedPlaced.size})`,
      )
    }
    for (const claim of gathering.claims) {
      const placed = orderedPlaced.get(claim.id)
      if (!placed) fail(`${status}: claim ${claim.id} не размещён на ORDERED-срезе`)
      if (placed.ownerId !== claim.ownerId || placed.flavor !== claim.flavor) {
        fail(
          `${status}: claim ${claim.id} (${claim.ownerId}/${claim.flavor}) не совпадает со срезом (${placed.ownerId}/${placed.flavor})`,
        )
      }
    }

    const orderedIds = gathering.pizzas
      .filter((pizza) => pizza.status === 'ORDERED')
      .map((pizza) => pizza.id)
    const cancelledIds = gathering.pizzas
      .filter((pizza) => pizza.status === 'CANCELLED')
      .map((pizza) => pizza.id)
    if (!deepEqual(gathering.result.orderedPizzaIds, orderedIds)) {
      fail(
        `${status}: result.orderedPizzaIds [${gathering.result.orderedPizzaIds.join(', ')}] != ORDERED [${orderedIds.join(', ')}]`,
      )
    }
    if (!deepEqual(gathering.result.cancelledPizzaIds, cancelledIds)) {
      fail(
        `${status}: result.cancelledPizzaIds [${gathering.result.cancelledPizzaIds.join(', ')}] != CANCELLED [${cancelledIds.join(', ')}]`,
      )
    }

    const resultMoney = gathering.result.money
    checkMoneyInvariants(resultMoney, `${status} result.money`)
    const expectedMoney = calculateMoney(state)
    if (!deepEqual(resultMoney, expectedMoney)) {
      fail(`${status}: result.money не совпадает с calculateMoney(state)`)
    }

    if (status === 'CLOSED_ORDER') {
      const actualEaters = new Set<string>()
      for (const pizza of gathering.pizzas) {
        if (pizza.status !== 'ORDERED') continue
        for (const slice of pizza.slices) {
          if (slice.ownerId) actualEaters.add(slice.ownerId)
        }
      }
      const sortedEaters = [...actualEaters].sort(compareIds)
      if (sortedEaters.length < 3) {
        fail(`CLOSED_ORDER: едоков ${sortedEaters.length} < 3`)
      }
      if (!deepEqual(gathering.result.eaters, sortedEaters)) {
        fail(
          `CLOSED_ORDER: result.eaters [${gathering.result.eaters.join(', ')}] != владельцы ORDERED [${sortedEaters.join(', ')}]`,
        )
      }
      if (!deepEqual(resultMoney.eaters, sortedEaters)) {
        fail(
          `CLOSED_ORDER: result.money.eaters [${resultMoney.eaters.join(', ')}] != владельцы ORDERED [${sortedEaters.join(', ')}]`,
        )
      }
      if (!deepEqual(resultMoney.orderedPizzaIds, orderedIds)) {
        fail('CLOSED_ORDER: result.money.orderedPizzaIds не совпадает с ORDERED-пиццами')
      }
    } else {
      if (gathering.pizzas.some((pizza) => pizza.status === 'ORDERED')) {
        fail('CLOSED_NO_ORDER: есть ORDERED-пицца')
      }
      if (gathering.pizzas.some((pizza) => pizza.status !== 'CANCELLED')) {
        fail('CLOSED_NO_ORDER: все пиццы должны быть CANCELLED')
      }
      if (gathering.claims.length !== 0) {
        fail(`CLOSED_NO_ORDER: claims должен быть пуст, получено ${gathering.claims.length}`)
      }
      if (gathering.result.orderedPizzaIds.length !== 0) {
        fail('CLOSED_NO_ORDER: orderedPizzaIds должен быть пуст')
      }
      if (gathering.result.eaters.length !== 0 || resultMoney.eaters.length !== 0) {
        fail('CLOSED_NO_ORDER: eaters должен быть пуст')
      }
      if (resultMoney.deliveryTotalKopecks !== 0) {
        fail(`CLOSED_NO_ORDER: доставка ${resultMoney.deliveryTotalKopecks} != 0`)
      }
      if (resultMoney.invoiceKopecks !== 0) {
        fail(`CLOSED_NO_ORDER: invoice ${resultMoney.invoiceKopecks} != 0`)
      }
      if (resultMoney.bankContributionKopecks !== 0) {
        fail(`CLOSED_NO_ORDER: bankContribution ${resultMoney.bankContributionKopecks} != 0`)
      }
      for (const [personId, person] of Object.entries(resultMoney.persons)) {
        if (person.payableKopecks !== 0) {
          fail(`CLOSED_NO_ORDER: у ${personId} payable=${person.payableKopecks} != 0`)
        }
      }
    }
  }

  // Копилка.
  if (!Number.isInteger(bank.totalKopecks) || bank.totalKopecks < 0) {
    fail(`копилка: totalKopecks ${bank.totalKopecks} должен быть целым >= 0`)
  }
  if (!Array.isArray(bank.contributions)) fail('копилка: contributions не массив')
  const contributionIds = new Set<string>()
  let contributionsSum = 0
  for (const contribution of bank.contributions) {
    if (typeof contribution.id !== 'string' || contribution.id.length === 0) {
      fail('копилка: взнос без id')
    }
    if (contributionIds.has(contribution.id)) {
      fail(`копилка: дублирующийся id взноса ${contribution.id}`)
    }
    contributionIds.add(contribution.id)
    if (!Number.isInteger(contribution.amountKopecks) || contribution.amountKopecks < 0) {
      fail(`копилка: взнос ${contribution.id} должен быть целым >= 0`)
    }
    if (!Number.isFinite(contribution.closedAt)) {
      fail(`копилка: взнос ${contribution.id} без корректного closedAt`)
    }
    contributionsSum += contribution.amountKopecks
  }
  if (contributionsSum !== bank.totalKopecks) {
    fail(`копилка: total ${bank.totalKopecks} != Σ взносов ${contributionsSum}`)
  }
}
