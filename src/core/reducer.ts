import { formatKopecks } from './format'
import {
  MIN_SLICES_TO_ORDER,
  SLICES_PER_PIZZA,
  compareIds,
  getMenuPizza,
  occupiedCount,
  pizzaLabel,
  pizzaTotalKopecks,
  sliceFlavorId,
  sliceId,
  validateFlavors,
} from './menu'
import { calculateMoney, priceChanges } from './money'
import { colorForIndex } from './palette'
import type {
  AppEvent,
  AppState,
  FlavorId,
  LogEntry,
  LogKind,
  Participant,
  Pizza,
  PriceChange,
  ReduceResult,
} from './types'

function cloneState(state: AppState): AppState {
  return structuredClone(state)
}

function findParticipant(state: AppState, id: string): Participant | undefined {
  return state.participants.find((person) => person.id === id)
}

function findPizza(state: AppState, pizzaId: string): Pizza | undefined {
  return state.gathering.pizzas.find((pizza) => pizza.id === pizzaId)
}

function flavorName(flavorId: FlavorId): string {
  return getMenuPizza(flavorId)?.name ?? flavorId
}

function halfSliceIndices(half: 'A' | 'B'): number[] {
  // halfA — левая половина (индексы 4..7), halfB — правая (0..3).
  return half === 'A' ? [4, 5, 6, 7] : [0, 1, 2, 3]
}

function halfOccupied(pizza: Pizza, half: 'A' | 'B'): number {
  return halfSliceIndices(half).reduce(
    (sum, index) => (pizza.slices[index]?.ownerId ? sum + 1 : sum),
    0,
  )
}

function hasWholeOnlyFlavor(pizza: Pick<Pizza, 'halfA' | 'halfB'>): boolean {
  const a = getMenuPizza(pizza.halfA)
  const b = getMenuPizza(pizza.halfB)
  return Boolean((a && !a.half_allowed) || (b && !b.half_allowed))
}

function appendLog(
  state: AppState,
  kind: LogKind,
  text: string,
  extra: { personId?: string; pizzaId?: string; changes?: PriceChange[] } = {},
): void {
  const gathering = state.gathering
  const id = gathering.nextLogSeq
  gathering.nextLogSeq += 1
  const entry: LogEntry = { id, at: state.now, kind, text }
  if (extra.personId) entry.personId = extra.personId
  if (extra.pizzaId) entry.pizzaId = extra.pizzaId
  if (extra.changes && extra.changes.length > 0) entry.changes = extra.changes
  gathering.log.push(entry)
}

function releaseAllSlices(pizza: Pizza): number {
  let released = 0
  for (const slice of pizza.slices) {
    if (slice.ownerId !== null) {
      slice.ownerId = null
      released += 1
    }
  }
  return released
}

function makePizza(id: string, halfA: string, halfB: string): Pizza {
  return {
    id,
    halfA,
    halfB,
    status: 'ACTIVE',
    slices: Array.from({ length: SLICES_PER_PIZZA }, (_, index) => ({
      index,
      ownerId: null,
    })),
  }
}

/**
 * Ищет активную пиццу, в которой есть свободный кусок нужного вкуса.
 * Пиццы и куски перебираются детерминированно по строковому id.
 */
function findFreeSliceForFlavor(
  state: AppState,
  flavor: FlavorId,
): { pizza: Pizza; sliceIndex: number } | null {
  const pizzas = [...state.gathering.pizzas].sort((a, b) => compareIds(a.id, b.id))
  for (const pizza of pizzas) {
    if (pizza.status !== 'ACTIVE') continue
    const freeSlices = pizza.slices
      .filter(
        (slice) =>
          slice.ownerId === null && sliceFlavorId(pizza, slice.index) === flavor,
      )
      .sort((a, b) => compareIds(sliceId(pizza.id, a.index), sliceId(pizza.id, b.index)))
    const first = freeSlices[0]
    if (first) return { pizza, sliceIndex: first.index }
  }
  return null
}

/** Доска генерируется из выбранных кусков: пустые активные пиццы исчезают. */
function removeEmptyActivePizzas(state: AppState): string[] {
  const removed: string[] = []
  const pizzas = state.gathering.pizzas
  for (let index = pizzas.length - 1; index >= 0; index -= 1) {
    const pizza = pizzas[index]
    if (pizza && pizza.status === 'ACTIVE' && occupiedCount(pizza) === 0) {
      pizzas.splice(index, 1)
      removed.push(pizza.id)
    }
  }
  return removed.reverse()
}

function formatPizzaLog(pizza: Pizza): string {
  return `${pizzaLabel(pizza)} (${pizza.id})`
}

interface FallbackSource {
  pizza: Pizza
  sliceIndex: number
}

function closeGathering(state: AppState, reason: 'deadline' | 'early'): void {
  const gathering = state.gathering
  if (gathering.status !== 'OPEN') return

  const beforeMoney = calculateMoney(state)
  const closedAt = state.now
  const fallbacks: Array<{
    personId: string
    fromFlavor: FlavorId
    toFlavor: FlavorId
    count: number
    targetPizzaId: string | null
    reason: 'moved' | 'no_target'
    sourcePizzaIds: string[]
  }> = []

  // Один проход фолбэков: порядок строкового id, без отката.
  const orderedPeople = [...state.participants].sort((a, b) => compareIds(a.id, b.id))
  for (const person of orderedPeople) {
    const fallback = person.fallback
    if (!fallback || person.status !== 'ACTIVE') continue

    // Источник — только активные пиццы, которые СЕЙЧАС недобрали (<6).
    const sourceEntries: FallbackSource[] = []
    for (const pizza of gathering.pizzas) {
      if (pizza.status !== 'ACTIVE') continue
      if (occupiedCount(pizza) >= MIN_SLICES_TO_ORDER) continue
      for (const slice of pizza.slices) {
        if (
          slice.ownerId === person.id &&
          sliceFlavorId(pizza, slice.index) === fallback.fromFlavor
        ) {
          sourceEntries.push({ pizza, sliceIndex: slice.index })
        }
      }
    }
    if (sourceEntries.length === 0) continue

    const count = sourceEntries.length
    const sourcePizzaIds = [...new Set(sourceEntries.map((entry) => entry.pizza.id))].sort(
      compareIds,
    )

    let target: { pizza: Pizza; freeCount: number } | null = null
    for (const pizza of gathering.pizzas) {
      if (pizza.status !== 'ACTIVE') continue
      // Цель — другая активная пицца (не исходная и не CANCELLED).
      if (sourcePizzaIds.includes(pizza.id)) continue
      const freeTo = pizza.slices.filter(
        (slice) =>
          slice.ownerId === null &&
          sliceFlavorId(pizza, slice.index) === fallback.toFlavor,
      ).length
      if (freeTo < count) continue
      const occupiedAfter = occupiedCount(pizza) + count
      if (occupiedAfter < MIN_SLICES_TO_ORDER) continue
      if (
        !target ||
        freeTo > target.freeCount ||
        (freeTo === target.freeCount && compareIds(pizza.id, target.pizza.id) < 0)
      ) {
        target = { pizza, freeCount: freeTo }
      }
    }

    if (!target) {
      for (const entry of sourceEntries) {
        const slice = entry.pizza.slices.find((item) => item.index === entry.sliceIndex)
        if (slice && slice.ownerId === person.id) slice.ownerId = null
      }
      fallbacks.push({
        personId: person.id,
        fromFlavor: fallback.fromFlavor,
        toFlavor: fallback.toFlavor,
        count,
        targetPizzaId: null,
        reason: 'no_target',
        sourcePizzaIds,
      })
      appendLog(
        state,
        'fallback',
        `${person.name}: ${count} кус. «${flavorName(fallback.fromFlavor)}» некуда перенести — куски освобождены`,
        { personId: person.id },
      )
      continue
    }

    const targetSlices = target.pizza.slices
      .filter(
        (slice) =>
          slice.ownerId === null &&
          sliceFlavorId(target.pizza, slice.index) === fallback.toFlavor,
      )
      .sort((a, b) =>
        compareIds(sliceId(target.pizza.id, a.index), sliceId(target.pizza.id, b.index)),
      )
      .slice(0, count)

    for (const entry of sourceEntries) {
      const slice = entry.pizza.slices.find((item) => item.index === entry.sliceIndex)
      if (slice && slice.ownerId === person.id) slice.ownerId = null
    }
    for (const slice of targetSlices) slice.ownerId = person.id

    fallbacks.push({
      personId: person.id,
      fromFlavor: fallback.fromFlavor,
      toFlavor: fallback.toFlavor,
      count,
      targetPizzaId: target.pizza.id,
      reason: 'moved',
      sourcePizzaIds,
    })
    appendLog(
      state,
      'fallback',
      `${person.name}: ${count} кус. «${flavorName(fallback.fromFlavor)}» перенесены на «${flavorName(fallback.toFlavor)}» (${target.pizza.id})`,
      { personId: person.id, pizzaId: target.pizza.id },
    )
  }

  const activePizzas = gathering.pizzas.filter((pizza) => pizza.status === 'ACTIVE')
  const orderedCandidates = activePizzas.filter(
    (pizza) => occupiedCount(pizza) >= MIN_SLICES_TO_ORDER,
  )
  const failingPizzas = activePizzas.filter(
    (pizza) => occupiedCount(pizza) < MIN_SLICES_TO_ORDER,
  )

  const candidateEaters = new Set<string>()
  for (const pizza of orderedCandidates) {
    for (const slice of pizza.slices) {
      if (slice.ownerId) candidateEaters.add(slice.ownerId)
    }
  }

  if (orderedCandidates.length === 0 || candidateEaters.size < 3) {
    const fewEaters = orderedCandidates.length > 0
    for (const pizza of failingPizzas) {
      const count = occupiedCount(pizza)
      releaseAllSlices(pizza)
      pizza.status = 'CANCELLED'
      pizza.cancelReason = 'underfilled'
      appendLog(
        state,
        'close',
        `Пицца ${formatPizzaLog(pizza)} не набрала кусков (${count}/8) — отменена`,
        { pizzaId: pizza.id },
      )
    }
    for (const pizza of orderedCandidates) {
      const count = occupiedCount(pizza)
      releaseAllSlices(pizza)
      pizza.status = 'CANCELLED'
      pizza.cancelReason = 'no_order'
      appendLog(
        state,
        'close',
        `Пицца ${formatPizzaLog(pizza)} набрана (${count}/8), но заказ не состоялся: участников меньше 3 — отменена`,
        { pizzaId: pizza.id },
      )
    }

    gathering.status = 'CLOSED_NO_ORDER'
    gathering.closedAt = closedAt
    gathering.closeReason = reason
    const money = calculateMoney(state)
    const message = fewEaters
      ? 'Не набралось 3 участников — договаривайтесь лично'
      : 'Ни одна пицца не набрала 6 кусков — заказ не состоялся'
    const cancelledPizzaIds = gathering.pizzas
      .filter((pizza) => pizza.status === 'CANCELLED')
      .map((pizza) => pizza.id)
    gathering.result = {
      status: 'CLOSED_NO_ORDER',
      closedAt,
      reason,
      cancelledPizzaIds,
      orderedPizzaIds: [],
      fallbacks,
      eaters: [],
      message,
      money,
    }
    const noOrderChanges = priceChanges(beforeMoney, money)
    appendLog(
      state,
      'close',
      `Заказ не состоялся: ${message} · скидка ${beforeMoney.discountPercent}% → 0%`,
      { changes: noOrderChanges },
    )
    return
  }

  for (const pizza of failingPizzas) {
    const count = occupiedCount(pizza)
    releaseAllSlices(pizza)
    pizza.status = 'CANCELLED'
    pizza.cancelReason = 'underfilled'
    appendLog(
      state,
      'close',
      `Пицца ${formatPizzaLog(pizza)} не набрала кусков (${count}/8) — отменена`,
      { pizzaId: pizza.id },
    )
  }
  for (const pizza of orderedCandidates) {
    pizza.status = 'ORDERED'
    appendLog(
      state,
      'close',
      `Пицца ${formatPizzaLog(pizza)} в заказе (${occupiedCount(pizza)}/8)`,
      { pizzaId: pizza.id },
    )
  }

  gathering.status = 'CLOSED_ORDER'
  gathering.closedAt = closedAt
  gathering.closeReason = reason
  const money = calculateMoney(state)

  if (money.bankContributionKopecks > 0) {
    state.bank.totalKopecks += money.bankContributionKopecks
    state.bank.contributions.push({
      id: `${gathering.id}-${closedAt}`,
      gatheringId: gathering.id,
      amountKopecks: money.bankContributionKopecks,
      closedAt,
    })
    appendLog(
      state,
      'bank',
      `В копилку офиса: +${formatKopecks(money.bankContributionKopecks)}`,
    )
  } else {
    appendLog(state, 'bank', 'Взнос в копилку: 0 ₽ — суммы сошлись без избытка')
  }
  const orderChanges = priceChanges(beforeMoney, money)
  appendLog(
    state,
    'close',
    `Скидка ${beforeMoney.discountPercent}% → ${money.discountPercent}% (−${formatKopecks(money.discountKopecks)}) · доставка ${formatKopecks(money.deliveryTotalKopecks)} · счёт ${formatKopecks(money.invoiceKopecks)} · к оплате всего ${formatKopecks(money.sumPayableKopecks)}`,
    { changes: orderChanges },
  )
  appendLog(state, 'close', 'Заказ отправлен в пиццерию')

  const cancelledPizzaIds = gathering.pizzas
    .filter((pizza) => pizza.status === 'CANCELLED')
    .map((pizza) => pizza.id)
  const orderedPizzaIds = orderedCandidates.map((pizza) => pizza.id)
  gathering.result = {
    status: 'CLOSED_ORDER',
    closedAt,
    reason,
    cancelledPizzaIds,
    orderedPizzaIds,
    fallbacks,
    eaters: money.eaters,
    message: 'Заказ отправлен в пиццерию',
    money,
  }
}

function handleSetTime(original: AppState, to: number): ReduceResult {
  if (!Number.isFinite(to)) {
    return { state: original, error: 'Некорректное время', changed: false }
  }
  const state = cloneState(original)

  if (state.gathering.status === 'OPEN' && state.now >= state.gathering.deadline) {
    closeGathering(state, 'deadline')
    if (to < state.now) {
      return {
        state,
        error: 'Нельзя перемотать время назад после закрытия сбора',
        changed: true,
      }
    }
    state.now = to
    return { state, changed: true }
  }

  if (state.gathering.status !== 'OPEN' && to < state.now) {
    return {
      state: original,
      error: 'Нельзя перемотать время назад после закрытия сбора',
      changed: false,
    }
  }

  state.now = to
  if (state.gathering.status === 'OPEN' && to >= state.gathering.deadline) {
    closeGathering(state, 'deadline')
    return { state, changed: true }
  }
  return { state, changed: state.now !== original.now }
}

export function reduce(original: AppState, event: AppEvent): ReduceResult {
  if (event.type === 'SET_ACTOR') {
    const state = cloneState(original)
    let closedChanged = false
    if (state.gathering.status === 'OPEN' && state.now >= state.gathering.deadline) {
      closeGathering(state, 'deadline')
      closedChanged = true
    }
    const person = findParticipant(state, event.actorId)
    if (!person) {
      return {
        state: closedChanged ? state : original,
        error: 'Участник не найден',
        changed: closedChanged,
      }
    }
    if (state.actorId === person.id) {
      return { state: closedChanged ? state : original, changed: closedChanged }
    }
    state.actorId = person.id
    return { state, changed: true }
  }

  if (event.type === 'SET_TIME') {
    return handleSetTime(original, event.to)
  }

  if (event.type === 'TICK') {
    if (original.gathering.status !== 'OPEN' || original.now < original.gathering.deadline) {
      return { state: original, changed: false }
    }
    const state = cloneState(original)
    closeGathering(state, 'deadline')
    return { state, changed: true }
  }

  const state = cloneState(original)
  let lazyClosed = false
  if (state.gathering.status === 'OPEN' && state.now >= state.gathering.deadline) {
    closeGathering(state, 'deadline')
    lazyClosed = true
  }

  const before = state.gathering.status === 'OPEN' ? calculateMoney(state) : null

  const fail = (error: string): ReduceResult => ({
    state,
    error,
    changed: lazyClosed,
  })

  const ok = (
    log?: {
      kind: LogKind
      text: string
      personId?: string
      pizzaId?: string
    },
  ): ReduceResult => {
    if (log) {
      let changes: PriceChange[] | undefined
      if (before && state.gathering.status === 'OPEN') {
        const after = calculateMoney(state)
        const delta = priceChanges(before, after)
        if (delta.length > 0) changes = delta
      }
      appendLog(state, log.kind, log.text, {
        personId: log.personId,
        pizzaId: log.pizzaId,
        changes,
      })
    }
    return { state, changed: true }
  }

  const requireOpen = (): string | null =>
    state.gathering.status === 'OPEN' ? null : 'Сбор уже закрыт'
  const requireHost = (): string | null =>
    state.actorId === state.hostId ? null : 'Это действие доступно только хосту'

  switch (event.type) {
    case 'CLAIM_FLAVOR_SLICE': {
      const openError = requireOpen()
      if (openError) return fail(openError)
      const actor = findParticipant(state, state.actorId)
      if (!actor) return fail('Участник не найден')
      if (actor.status !== 'ACTIVE') {
        return fail('Вы вышли из сбора — сначала вернитесь в сбор')
      }
      if (!getMenuPizza(event.flavor)) return fail('Неизвестный вкус')
      const suitable = findFreeSliceForFlavor(state, event.flavor)
      let pizza: Pizza
      let sliceIndex: number
      let created = false
      if (suitable) {
        pizza = suitable.pizza
        sliceIndex = suitable.sliceIndex
      } else {
        const seq = state.gathering.nextPizzaSeq
        const id = `p${String(seq).padStart(2, '0')}`
        state.gathering.nextPizzaSeq = seq + 1
        pizza = makePizza(id, event.flavor, event.flavor)
        state.gathering.pizzas.push(pizza)
        sliceIndex = 0
        created = true
      }
      const slice = pizza.slices[sliceIndex]
      if (!slice) return fail('Кусок не найден')
      slice.ownerId = actor.id
      const flavorLabel = flavorName(event.flavor)
      return ok({
        kind: 'claim',
        personId: actor.id,
        pizzaId: pizza.id,
        text: created
          ? `${actor.name}: взят кусок «${flavorLabel}» · создана пицца ${formatPizzaLog(pizza)} · ${formatKopecks(pizzaTotalKopecks(pizza))}`
          : `${actor.name}: взят кусок ${sliceIndex + 1} «${flavorLabel}» — ${formatPizzaLog(pizza)}`,
      })
    }

    case 'RELEASE_SLICE': {
      const openError = requireOpen()
      if (openError) return fail(openError)
      const actor = findParticipant(state, state.actorId)
      if (!actor) return fail('Участник не найден')
      const pizza = findPizza(state, event.pizzaId)
      if (!pizza) return fail('Пицца не найдена')
      if (pizza.status !== 'ACTIVE') return fail('Пицца отменена или уже в заказе')
      const slice = pizza.slices[event.sliceIndex]
      if (!slice) return fail('Кусок не найден')
      if (!slice.ownerId) return fail('Кусок уже свободен')
      if (slice.ownerId !== actor.id) return fail('Это чужой кусок')
      slice.ownerId = null
      const flavor = flavorName(sliceFlavorId(pizza, slice.index))
      let text = `${actor.name}: освобождён кусок ${slice.index + 1} «${flavor}» — ${formatPizzaLog(pizza)}`
      if (occupiedCount(pizza) === 0) {
        const index = state.gathering.pizzas.findIndex((item) => item.id === pizza.id)
        if (index >= 0) state.gathering.pizzas.splice(index, 1)
        text += ' · пустая пицца убрана с доски'
      }
      return ok({
        kind: 'release',
        personId: actor.id,
        pizzaId: pizza.id,
        text,
      })
    }

    case 'LEAVE': {
      const actor = findParticipant(state, state.actorId)
      if (!actor) return fail('Участник не найден')
      if (actor.status === 'LEFT') return fail('Участник уже вышел из сбора')
      if (state.gathering.status === 'OPEN') {
        let released = 0
        for (const pizza of state.gathering.pizzas) {
          if (pizza.status !== 'ACTIVE') continue
          for (const slice of pizza.slices) {
            if (slice.ownerId === actor.id) {
              slice.ownerId = null
              released += 1
            }
          }
        }
        const removedPizzas = removeEmptyActivePizzas(state)
        actor.fallback = null
        actor.status = 'LEFT'
        return ok({
          kind: 'leave',
          personId: actor.id,
          text:
            released > 0
              ? `${actor.name}: выход из сбора — освобождено кусков: ${released}${removedPizzas.length > 0 ? `, пустых пицц убрано: ${removedPizzas.length}` : ''}, фолбэк стёрт`
              : `${actor.name}: выход из сбора — фолбэк стёрт`,
        })
      }
      actor.status = 'LEFT'
      return ok({
        kind: 'leave',
        personId: actor.id,
        text: `${actor.name}: выход из сбора — долг заморожен`,
      })
    }

    case 'REJOIN': {
      const actor = findParticipant(state, state.actorId)
      if (!actor) return fail('Участник не найден')
      if (actor.status === 'ACTIVE') return fail('Участник уже в сборе')
      actor.status = 'ACTIVE'
      return ok({
        kind: 'rejoin',
        personId: actor.id,
        text:
          state.gathering.status === 'OPEN'
            ? `${actor.name}: возврат в сбор (прежние куски и фолбэк не восстановлены)`
            : `${actor.name}: возврат в сбор (только просмотр)`,
      })
    }

    case 'SET_FALLBACK': {
      const openError = requireOpen()
      if (openError) return fail(openError)
      const actor = findParticipant(state, state.actorId)
      if (!actor) return fail('Участник не найден')
      if (actor.status !== 'ACTIVE') {
        return fail('Вы вышли из сбора — сначала вернитесь в сбор')
      }
      if (event.fromFlavor === null || event.fromFlavor === undefined) {
        if (!actor.fallback) return { state, changed: lazyClosed }
        actor.fallback = null
        return ok({
          kind: 'fallback-setting',
          personId: actor.id,
          text: `${actor.name}: автофолбэк убран`,
        })
      }
      const fromFlavor = event.fromFlavor
      const toFlavor = event.toFlavor ?? null
      if (!toFlavor) return fail('Выберите вкус замены')
      if (fromFlavor === toFlavor) return fail('Вкус замены должен отличаться от исходного')
      if (!getMenuPizza(fromFlavor) || !getMenuPizza(toFlavor)) {
        return fail('Неизвестный вкус')
      }
      actor.fallback = { fromFlavor, toFlavor }
      return ok({
        kind: 'fallback-setting',
        personId: actor.id,
        text: `${actor.name}: автофолбэк «${flavorName(fromFlavor)}» → «${flavorName(toFlavor)}»`,
      })
    }

    case 'ADD_PARTICIPANT': {
      const openError = requireOpen()
      if (openError) return fail(openError)
      const hostError = requireHost()
      if (hostError) return fail(hostError)
      const name = event.name.trim()
      if (!name) return fail('Введите имя участника')
      if (name.length > 40) return fail('Имя слишком длинное (до 40 символов)')
      if (state.participants.length >= 30) {
        return fail('В ростере уже 30 участников — лимит достигнут')
      }
      if (
        state.participants.some(
          (participant) => participant.name.toLowerCase() === name.toLowerCase(),
        )
      ) {
        return fail('Участник с таким именем уже есть')
      }
      let seq = state.nextParticipantSeq
      let id = `custom-${String(seq).padStart(2, '0')}`
      while (state.participants.some((participant) => participant.id === id)) {
        seq += 1
        id = `custom-${String(seq).padStart(2, '0')}`
      }
      state.nextParticipantSeq = seq + 1
      state.participants.push({
        id,
        name,
        color: colorForIndex(state.participants.length),
        status: 'ACTIVE',
        fallback: null,
        custom: true,
      })
      return ok({
        kind: 'participant',
        text: `Хост добавил(а) участника: ${name} (${id})`,
      })
    }

    case 'SET_PIZZA_FLAVORS': {
      const openError = requireOpen()
      if (openError) return fail(openError)
      const hostError = requireHost()
      if (hostError) return fail(hostError)
      const pizza = findPizza(state, event.pizzaId)
      if (!pizza) return fail('Пицца не найдена')
      if (pizza.status !== 'ACTIVE') return fail('Пицца уже отменена или в заказе')
      const validation = validateFlavors(event.halfA, event.halfB)
      if (!validation.ok) return fail(validation.error)
      if (pizza.halfA === event.halfA && pizza.halfB === event.halfB) {
        return { state, changed: lazyClosed }
      }
      const occupied = occupiedCount(pizza)
      if (hasWholeOnlyFlavor(pizza) && occupied > 0) {
        return fail('Гавайскую можно менять только пока пицца пуста')
      }
      if (hasWholeOnlyFlavor(event) && occupied > 0) {
        return fail('Гавайскую можно выбрать только для пустой пиццы')
      }
      if (event.halfA !== pizza.halfA && halfOccupied(pizza, 'A') > 0) {
        return fail('На левой половине уже есть куски — вкус заблокирован')
      }
      if (event.halfB !== pizza.halfB && halfOccupied(pizza, 'B') > 0) {
        return fail('На правой половине уже есть куски — вкус заблокирован')
      }
      const oldLabel = formatPizzaLog(pizza)
      pizza.halfA = event.halfA
      pizza.halfB = event.halfB
      return ok({
        kind: 'host',
        pizzaId: pizza.id,
        text: `Хост изменил вкус: ${oldLabel} → ${formatPizzaLog(pizza)}`,
      })
    }

    case 'CANCEL_PIZZA': {
      const openError = requireOpen()
      if (openError) return fail(openError)
      const hostError = requireHost()
      if (hostError) return fail(hostError)
      const pizza = findPizza(state, event.pizzaId)
      if (!pizza) return fail('Пицца не найдена')
      if (pizza.status !== 'ACTIVE') return fail('Можно отменить только активную пиццу')
      const released = releaseAllSlices(pizza)
      pizza.status = 'CANCELLED'
      pizza.cancelReason = 'host'
      return ok({
        kind: 'host',
        pizzaId: pizza.id,
        text:
          released > 0
            ? `Хост отменил пиццу ${formatPizzaLog(pizza)} — освобождено кусков: ${released}`
            : `Хост отменил пиццу ${formatPizzaLog(pizza)}`,
      })
    }

    case 'REMOVE_PIZZA': {
      const openError = requireOpen()
      if (openError) return fail(openError)
      const hostError = requireHost()
      if (hostError) return fail(hostError)
      const index = state.gathering.pizzas.findIndex((pizza) => pizza.id === event.pizzaId)
      if (index < 0) return fail('Пицца не найдена')
      const pizza = state.gathering.pizzas[index]
      if (!pizza) return fail('Пицца не найдена')
      if (pizza.status === 'ORDERED') return fail('Пицца уже в заказе')
      if (pizza.status === 'ACTIVE' && occupiedCount(pizza) > 0) {
        return fail('Пицца не пуста — отмените её, чтобы освободить куски')
      }
      const label = formatPizzaLog(pizza)
      state.gathering.pizzas.splice(index, 1)
      return ok({ kind: 'host', pizzaId: pizza.id, text: `Хост убрал пиццу ${label}` })
    }

    case 'EXTEND_DEADLINE': {
      const openError = requireOpen()
      if (openError) return fail(openError)
      const hostError = requireHost()
      if (hostError) return fail(hostError)
      if (!Number.isFinite(event.deadline)) return fail('Некорректный дедлайн')
      if (event.deadline <= state.gathering.deadline) {
        return fail('Дедлайн можно только продлить')
      }
      const deltaMinutes = Math.max(
        1,
        Math.round((event.deadline - state.gathering.deadline) / 60000),
      )
      state.gathering.deadline = event.deadline
      return ok({
        kind: 'host',
        text: `Хост продлил дедлайн на ${deltaMinutes} мин`,
      })
    }

    case 'CLOSE_EARLY': {
      const openError = requireOpen()
      if (openError) return fail(openError)
      const hostError = requireHost()
      if (hostError) return fail(hostError)
      closeGathering(state, 'early')
      return { state, changed: true }
    }

    case 'CREATE_GATHERING': {
      const hostError = requireHost()
      if (hostError) return fail(hostError)
      if (state.gathering.status === 'OPEN') {
        return fail('Сбор уже идёт — сначала закройте текущий')
      }
      if (!Number.isFinite(event.deadline) || event.deadline <= state.now) {
        return fail('Дедлайн нового сбора должен быть в будущем')
      }
      if (state.participants.length < 3 || state.participants.length > 30) {
        return fail('В ростере должно быть от 3 до 30 участников')
      }
      const seq = state.nextGatheringSeq
      const id = `g-${String(seq).padStart(2, '0')}`
      state.nextGatheringSeq = seq + 1
      const createdAt = state.now
      state.participants = state.participants.map((participant) => ({
        ...participant,
        status: 'ACTIVE',
        fallback: null,
      }))
      state.actorId = state.hostId
      const minutes = Math.max(1, Math.round((event.deadline - createdAt) / 60000))
      state.gathering = {
        id,
        status: 'OPEN',
        createdAt,
        deadline: event.deadline,
        closedAt: null,
        closeReason: null,
        pizzas: [],
        nextPizzaSeq: 1,
        nextLogSeq: 2,
        result: null,
        log: [
          {
            id: 1,
            at: createdAt,
            kind: 'host',
            text: `Хост создал новый сбор ${id}: в ростере ${state.participants.length} участников, дедлайн через ${minutes} мин.`,
          },
        ],
      }
      return { state, changed: true }
    }

    default:
      return fail('Неизвестное событие')
  }
}
