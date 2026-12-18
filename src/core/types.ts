export type FlavorId = string
export type PizzaId = string
export type PersonId = string

export type PizzaStatus = 'ACTIVE' | 'CANCELLED' | 'ORDERED'
export type GatheringStatus = 'OPEN' | 'CLOSED_ORDER' | 'CLOSED_NO_ORDER'
export type ParticipantStatus = 'ACTIVE' | 'LEFT'
export type SliceState = 'FREE' | 'CLAIMED' | 'ORDERED' | 'COMMON'
export type CloseReason = 'deadline' | 'early'

export interface MenuPizza {
  id: FlavorId
  name: string
  price: number
  vegetarian: boolean
  half_allowed: boolean
  note?: string
}

export interface VolumeDiscount {
  from_pizzas: number
  percent: number
}

export interface Menu {
  currency: string
  slices_per_pizza: number
  slices_per_half: number
  min_slices_to_order: number
  delivery_fee: number
  volume_discounts: VolumeDiscount[]
  pizzas: MenuPizza[]
}

export interface PersonSeed {
  id: PersonId
  name: string
  note?: string
}

export interface FallbackPreference {
  fromFlavor: FlavorId
  toFlavor: FlavorId
}

export interface Participant {
  id: PersonId
  name: string
  note?: string
  color: string
  status: ParticipantStatus
  fallback: FallbackPreference | null
  custom?: boolean
}

export interface Claim {
  id: string
  ownerId: PersonId
  flavor: FlavorId
  claimedAt: number
}

export interface RepackMove {
  claimId: string
  ownerId: PersonId
  flavor: FlavorId
  fromPizzaId: PizzaId | null
  fromSliceIndex: number | null
  toPizzaId: PizzaId
  toSliceIndex: number
}

export interface Slice {
  index: number
  ownerId: PersonId | null
  claimId?: string | null
}

export type CancelReason = 'underfilled' | 'no_order'

export interface Pizza {
  id: PizzaId
  halfA: FlavorId | null
  halfB: FlavorId | null
  status: PizzaStatus
  cancelReason?: CancelReason
  slices: Slice[]
}

export interface PriceChange {
  personId: PersonId
  deltaKopecks: number
}

export type LogKind =
  | 'claim'
  | 'release'
  | 'leave'
  | 'rejoin'
  | 'repack'
  | 'fallback'
  | 'fallback-setting'
  | 'host'
  | 'participant'
  | 'close'
  | 'bank'

export interface LogEntry {
  id: number
  at: number
  kind: LogKind
  text: string
  personId?: PersonId
  pizzaId?: PizzaId
  changes?: PriceChange[]
  moves?: RepackMove[]
}

export interface SliceCharge {
  sliceId: string
  pizzaId: PizzaId
  sliceIndex: number
  flavorId: FlavorId
  baseKopecks: number
  chargedKopecks: number
}

export interface PizzaMoneyInfo {
  pizzaId: PizzaId
  totalKopecks: number
  discountedKopecks: number
  occupied: number
  baseSliceKopecks: Record<FlavorId, number>
  sliceCharges: SliceCharge[]
}

export interface PersonBreakdown {
  personId: PersonId
  slices: SliceCharge[]
  pizzaKopecks: number
  deliveryKopecks: number
  exactKopecks: number
  payableKopecks: number
  contributionKopecks: number
  isEater: boolean
}

export interface MoneyBreakdown {
  orderedPizzaIds: PizzaId[]
  pizzas: Record<PizzaId, PizzaMoneyInfo>
  subtotalKopecks: number
  discountPercent: number
  discountKopecks: number
  pizzasAfterDiscountKopecks: number
  deliveryTotalKopecks: number
  deliveryByPerson: Record<PersonId, number>
  invoiceKopecks: number
  eaters: PersonId[]
  persons: Record<PersonId, PersonBreakdown>
  sumPayableKopecks: number
  bankContributionKopecks: number
}

export interface FallbackResolution {
  personId: PersonId
  fromFlavor: FlavorId
  toFlavor: FlavorId
  count: number
  targetPizzaId: PizzaId | null
  reason: 'moved' | 'no_target'
  sourcePizzaIds: PizzaId[]
}

export interface CloseResult {
  status: 'CLOSED_ORDER' | 'CLOSED_NO_ORDER'
  closedAt: number
  reason: CloseReason
  cancelledPizzaIds: PizzaId[]
  orderedPizzaIds: PizzaId[]
  fallbacks: FallbackResolution[]
  eaters: PersonId[]
  message: string
  money: MoneyBreakdown
}

export interface Gathering {
  id: string
  status: GatheringStatus
  createdAt: number
  deadline: number
  closedAt: number | null
  closeReason: CloseReason | null
  claims: Claim[]
  firstClaimAt: Record<FlavorId, number>
  nextClaimSeq: number
  movedClaimIds: string[]
  pizzas: Pizza[]
  nextLogSeq: number
  result: CloseResult | null
  log: LogEntry[]
}

export interface BankContribution {
  id: string
  gatheringId: string
  amountKopecks: number
  closedAt: number
}

export interface Bank {
  totalKopecks: number
  contributions: BankContribution[]
}

export interface AppState {
  schemaVersion: 3
  now: number
  actorId: PersonId
  hostId: PersonId
  participants: Participant[]
  nextParticipantSeq: number
  nextGatheringSeq: number
  gathering: Gathering
  bank: Bank
}

export type AppEvent =
  | { type: 'SET_ACTOR'; actorId: PersonId }
  | { type: 'SET_TIME'; to: number }
  | { type: 'TICK' }
  | { type: 'CLAIM_FLAVOR_SLICE'; flavor: FlavorId }
  | { type: 'RELEASE_CLAIM'; claimId: string }
  | { type: 'LEAVE' }
  | { type: 'REJOIN' }
  | { type: 'SET_FALLBACK'; fromFlavor: FlavorId | null; toFlavor?: FlavorId | null }
  | { type: 'ADD_PARTICIPANT'; name: string }
  | { type: 'CANCEL_PIZZA'; pizzaId: PizzaId }
  | { type: 'EXTEND_DEADLINE'; deadline: number }
  | { type: 'CLOSE_EARLY' }
  | { type: 'CREATE_GATHERING'; deadline: number }

export interface ReduceResult {
  state: AppState
  error?: string
  changed: boolean
}
