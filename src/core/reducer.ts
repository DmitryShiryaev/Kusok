import { formatKopecks } from './format'
import {
  MIN_SLICES_TO_ORDER,
  compareIds,
  getMenuPizza,
  occupiedCount,
  pizzaLabel,
  sliceFlavorId,
  sliceId,
} from './menu'
import { calculateMoney, priceChanges } from './money'
import { colorForIndex } from './palette'
import {
  computeFirstClaimAt,
  computeRepackMoves,
  findClaimLocation,
  makeClaimId,
  packPizzas,
} from './packing'
import type {
  AppEvent,
  AppState,
  Claim,
  FlavorId,
  LogEntry,
  LogKind,
  Participant,
  Pizza,
  PriceChange,
  RepackMove,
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

function flavorName(flavorId: FlavorId | null): string {
  if (!flavorId) return 'пустая половина'
  return getMenuPizza(flavorId)?.name ?? flavorId
}

function appendLog(
  state: AppState,
  kind: LogKind,
  text: string,
  extra: {
    personId?: string
    pizzaId?: string
    changes?: PriceChange[]
    moves?: RepackMove[]
  } = {},
): void {
  const gathering = state.gathering
  const id = gathering.nextLogSeq
  gathering.nextLogSeq += 1
  const entry: LogEntry = { id, at: state.now, kind, text }
  if (extra.personId) entry.personId = extra.personId
  if (extra.pizzaId) entry.pizzaId = extra.pizzaId
  if (extra.changes && extra.changes.length > 0) entry.changes = extra.changes
  if (extra.moves && extra.moves.length > 0) entry.moves = extra.moves
  gathering.log.push(entry)
}

function releaseAllSlices(pizza: Pizza): number {
  let released = 0
  for (const slice of pizza.slices) {
    if (slice.ownerId !== null || slice.claimId) {
      if (slice.ownerId !== null) released += 1
      slice.ownerId = null
      slice.claimId = null
    }
  }
  return released
}

function formatPizzaLog(pizza: Pizza): string {
  return `${pizzaLabel(pizza)} (${pizza.id})`
}

function movesSummary(state: AppState, moves: RepackMove[]): string {
  return moves
    .map((move) => {
      const person = findParticipant(state, move.ownerId)?.name ?? move.ownerId
      const from = move.fromPizzaId
        ? `${move.fromPizzaId}#${(move.fromSliceIndex ?? 0) + 1}`
        : 'новая'
      return `${person} · ${flavorName(move.flavor)}: ${from} → ${move.toPizzaId}#${move.toSliceIndex + 1}`
    })
    .join('; ')
}

function syncFirstClaimAt(state: AppState): void {
  state.gathering.firstClaimAt = computeFirstClaimAt(state.gathering.claims)
}

/**
 * Пересобирает каноническую доску из спроса и фиксирует перемещения.
 * Возвращает список перемещений; лог repack дописывается, если logMoves=true.
 */
function repackState(state: AppState, logMoves = true): RepackMove[] {
  const oldPizzas = state.gathering.pizzas
  const newPizzas = packPizzas(state.gathering.claims, state.gathering.firstClaimAt)
  const moves = computeRepackMoves(oldPizzas, newPizzas)
  state.gathering.pizzas = newPizzas
  state.gathering.movedClaimIds = moves.map((move) => move.claimId)
  if (logMoves && moves.length > 0) {
    appendLog(state, 'repack', `Пересборка: ${movesSummary(state, moves)}`, { moves })
  }
  return moves
}

interface FallbackResolution {
  personId: string
  fromFlavor: FlavorId
  toFlavor: FlavorId
  count: number
  targetPizzaId: string | null
  reason: 'moved' | 'no_target'
  sourcePizzaIds: string[]
}

function closeGathering(state: AppState, reason: 'deadline' | 'early'): void {
  const gathering = state.gathering
  if (gathering.status !== 'OPEN') return

  // Финальная каноническая упаковка перед заморозкой (D22).
  const finalRepackMoves = repackState(state)
  const beforeMoney = calculateMoney(state)
  const closedAt = state.now
  const fallbacks: FallbackResolution[] = []
  const fallbackMoves: RepackMove[] = []
  const claimsById = new Map(gathering.claims.map((claim) => [claim.id, claim]))

  // Один проход фолбэков по строковому id, без отката; без пересборки после.
  const orderedPeople = [...state.participants].sort((a, b) => compareIds(a.id, b.id))
  for (const person of orderedPeople) {
    const fallback = person.fallback
    if (!fallback || person.status !== 'ACTIVE') continue

    const sourceEntries: Array<{ pizza: Pizza; sliceIndex: number; claimId: string }> = []
    for (const pizza of gathering.pizzas) {
      if (pizza.status !== 'ACTIVE') continue
      if (occupiedCount(pizza) >= MIN_SLICES_TO_ORDER) continue
      for (const slice of pizza.slices) {
        if (
          slice.ownerId === person.id &&
          slice.claimId &&
          sliceFlavorId(pizza, slice.index) === fallback.fromFlavor
        ) {
          sourceEntries.push({ pizza, sliceIndex: slice.index, claimId: slice.claimId })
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
        if (slice && slice.ownerId === person.id) {
          slice.ownerId = null
          slice.claimId = null
        }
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

    sourceEntries.forEach((entry, index) => {
      const targetSlice = targetSlices[index]
      if (!targetSlice) return
      const sourceSlice = entry.pizza.slices.find((item) => item.index === entry.sliceIndex)
      const claim = claimsById.get(entry.claimId)
      if (claim) claim.flavor = fallback.toFlavor
      if (sourceSlice) {
        sourceSlice.ownerId = null
        sourceSlice.claimId = null
      }
      targetSlice.ownerId = person.id
      targetSlice.claimId = entry.claimId
      fallbackMoves.push({
        claimId: entry.claimId,
        ownerId: person.id,
        flavor: fallback.toFlavor,
        fromPizzaId: entry.pizza.id,
        fromSliceIndex: entry.sliceIndex,
        toPizzaId: target.pizza.id,
        toSliceIndex: targetSlice.index,
      })
    })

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

  const closeRepackMoves = [...finalRepackMoves, ...fallbackMoves]
  if (closeRepackMoves.length > 0) {
    gathering.movedClaimIds = closeRepackMoves.map((move) => move.claimId)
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

  const logCloseRepackAndClaims = (orderedCount: number, cancelledCount: number): void => {
    appendLog(
      state,
      'repack',
      closeRepackMoves.length > 0
        ? `Пересборка при закрытии: ${movesSummary(state, closeRepackMoves)} · в заказе: ${orderedCount}, отменено: ${cancelledCount}`
        : `Пересборка при закрытии: перемещений нет · в заказе: ${orderedCount}, отменено: ${cancelledCount}`,
      { moves: closeRepackMoves },
    )
    const surviving: Claim[] = []
    for (const pizza of gathering.pizzas) {
      if (pizza.status !== 'ORDERED') continue
      for (const slice of pizza.slices) {
        if (!slice.ownerId || !slice.claimId) continue
        const flavor = sliceFlavorId(pizza, slice.index)
        if (!flavor) continue
        const existing = claimsById.get(slice.claimId)
        surviving.push({
          id: slice.claimId,
          ownerId: slice.ownerId,
          flavor,
          claimedAt: existing?.claimedAt ?? closedAt,
        })
      }
    }
    surviving.sort((a, b) => compareIds(a.id, b.id))
    gathering.claims = surviving
    gathering.firstClaimAt = computeFirstClaimAt(surviving)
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
    logCloseRepackAndClaims(0, failingPizzas.length + orderedCandidates.length)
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
  logCloseRepackAndClaims(orderedCandidates.length, failingPizzas.length)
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
      const flavor = event.flavor
      if (!getMenuPizza(flavor)) return fail('Неизвестный вкус')
      const seq = state.gathering.nextClaimSeq
      state.gathering.nextClaimSeq = seq + 1
      const claimId = makeClaimId(seq)
      state.gathering.claims.push({
        id: claimId,
        ownerId: actor.id,
        flavor,
        claimedAt: state.now,
      })
      syncFirstClaimAt(state)
      repackState(state)
      const location = findClaimLocation(state.gathering.pizzas, claimId)
      const pizza = location ? findPizza(state, location.pizzaId) : undefined
      const pizzaText = pizza ? formatPizzaLog(pizza) : 'пицца'
      return ok({
        kind: 'claim',
        personId: actor.id,
        pizzaId: location?.pizzaId,
        text:
          location && pizza
            ? `${actor.name}: взят кусок «${flavorName(flavor)}» — ${pizzaText}, кусок ${location.sliceIndex + 1}`
            : `${actor.name}: взят кусок «${flavorName(flavor)}»`,
      })
    }

    case 'RELEASE_CLAIM': {
      const openError = requireOpen()
      if (openError) return fail(openError)
      const actor = findParticipant(state, state.actorId)
      if (!actor) return fail('Участник не найден')
      const claim = state.gathering.claims.find((item) => item.id === event.claimId)
      if (!claim) return fail('Заявка не найдена')
      if (claim.ownerId !== actor.id) return fail('Это чужой кусок')
      const oldLocation = findClaimLocation(state.gathering.pizzas, claim.id)
      const oldPizza = oldLocation ? findPizza(state, oldLocation.pizzaId) : undefined
      const flavor = flavorName(claim.flavor)
      state.gathering.claims = state.gathering.claims.filter((item) => item.id !== event.claimId)
      syncFirstClaimAt(state)
      repackState(state)
      return ok({
        kind: 'release',
        personId: actor.id,
        pizzaId: oldLocation?.pizzaId,
        text: oldPizza
          ? `${actor.name}: освобождён кусок «${flavor}» — ${formatPizzaLog(oldPizza)}`
          : `${actor.name}: освобождён кусок «${flavor}»`,
      })
    }

    case 'LEAVE': {
      const actor = findParticipant(state, state.actorId)
      if (!actor) return fail('Участник не найден')
      if (actor.status === 'LEFT') return fail('Участник уже вышел из сбора')
      if (state.gathering.status === 'OPEN') {
        const released = state.gathering.claims.filter((claim) => claim.ownerId === actor.id).length
        state.gathering.claims = state.gathering.claims.filter(
          (claim) => claim.ownerId !== actor.id,
        )
        syncFirstClaimAt(state)
        repackState(state)
        actor.fallback = null
        actor.status = 'LEFT'
        return ok({
          kind: 'leave',
          personId: actor.id,
          text:
            released > 0
              ? `${actor.name}: выход из сбора — освобождено кусков: ${released}, фолбэк стёрт`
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

    case 'CANCEL_PIZZA': {
      const openError = requireOpen()
      if (openError) return fail(openError)
      const hostError = requireHost()
      if (hostError) return fail(hostError)
      const pizza = findPizza(state, event.pizzaId)
      if (!pizza) return fail('Пицца не найдена')
      if (pizza.status !== 'ACTIVE') return fail('Можно отменить только активную пиццу')
      const label = formatPizzaLog(pizza)
      const releaseIds = new Set<string>()
      for (const slice of pizza.slices) {
        if (slice.claimId) releaseIds.add(slice.claimId)
      }
      const released = releaseIds.size
      state.gathering.claims = state.gathering.claims.filter(
        (claim) => !releaseIds.has(claim.id),
      )
      syncFirstClaimAt(state)
      repackState(state)
      return ok({
        kind: 'host',
        pizzaId: pizza.id,
        text:
          released > 0
            ? `Хост отменил пиццу ${label} — освобождено кусков: ${released}`
            : `Хост отменил пиццу ${label}`,
      })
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
        claims: [],
        firstClaimAt: {},
        nextClaimSeq: 1,
        movedClaimIds: [],
        pizzas: [],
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
