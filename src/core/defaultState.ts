import { MENU } from './menu'
import { colorForIndex } from './palette'
import type { AppState, Menu, Participant, PersonSeed } from './types'

export function createInitialState(
  people: PersonSeed[],
  now: number,
  menu: Menu = MENU,
): AppState {
  const participants: Participant[] = people.map((person, index) => ({
    id: person.id,
    name: person.name,
    note: person.note,
    color: colorForIndex(index),
    status: 'ACTIVE',
    fallback:
      person.id === 'borya'
        ? { fromFlavor: 'pepperoni', toFlavor: 'margherita' }
        : null,
    custom: false,
  }))

  const hostId = participants.find((person) => person.id === 'anya')?.id ??
    participants[0]?.id ??
    'anya'

  const discountHint = menu.volume_discounts
    .map((tier) => `${tier.percent}% от ${tier.from_pizzas}`)
    .join(', ')

  const nowIsoMinute = 60 * 60 * 1000

  return {
    schemaVersion: 2,
    now,
    actorId: hostId,
    hostId,
    participants,
    nextParticipantSeq: 1,
    nextGatheringSeq: 1,
    gathering: {
      id: 'demo-friday',
      status: 'OPEN',
      createdAt: now,
      deadline: now + nowIsoMinute,
      closedAt: null,
      closeReason: null,
      pizzas: [],
      nextPizzaSeq: 1,
      nextLogSeq: 2,
      result: null,
      log: [
        {
          id: 1,
          at: now,
          kind: 'host',
          text: `Демо-сбор создан: Аня — хост, дедлайн через 60 минут. Скидки: ${discountHint}. Кусок выбирается вкусом из меню — пицца появится сама.`,
        },
      ],
    },
    bank: {
      totalKopecks: 0,
      contributions: [],
    },
  }
}
