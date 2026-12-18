import {
  createInitialState,
  isValidState,
  reduce,
  type AppEvent,
  type AppState,
  type ReduceResult,
} from '../core'
import { PEOPLE } from '../data'

const DB_NAME = 'kusok'
const DB_VERSION = 1
const STORE_NAME = 'state'
const STATE_KEY = 'app'
const CHANNEL_NAME = 'kusok-sync'

let dbPromise: Promise<IDBDatabase | null> | null = null
let memoryState: AppState | null = null
let channel: BroadcastChannel | null = null

function ensureChannel(): BroadcastChannel | null {
  if (channel) return channel
  if (typeof BroadcastChannel === 'undefined') return null
  try {
    channel = new BroadcastChannel(CHANNEL_NAME)
  } catch {
    channel = null
  }
  return channel
}

function getDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null)
      return
    }
    let request: IDBOpenDBRequest
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION)
    } catch {
      resolve(null)
      return
    }
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
    request.onblocked = () => resolve(null)
  })
  return dbPromise
}

function normalizeOnLoad(state: AppState): AppState {
  // Догоняем дедлайн, если вкладку закрыли до его наступления.
  return reduce(state, { type: 'TICK' }).state
}

function defaultState(now: number): AppState {
  return createInitialState(PEOPLE, now)
}

export interface PersistenceOpenResult {
  state: AppState
  mode: 'idb' | 'memory'
}

export async function openPersistence(now: number = Date.now()): Promise<PersistenceOpenResult> {
  const db = await getDb()
  if (!db) {
    memoryState = memoryState ? normalizeOnLoad(memoryState) : defaultState(now)
    return { state: memoryState, mode: 'memory' }
  }

  try {
    const state = await new Promise<AppState>((resolve) => {
      let next = defaultState(now)
      let finished = false
      const finish = (value: AppState) => {
        if (finished) return
        finished = true
        resolve(value)
      }
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        const store = tx.objectStore(STORE_NAME)
        const request = store.get(STATE_KEY)
        request.onsuccess = () => {
          try {
            const stored: unknown = request.result
            const base = isValidState(stored) ? stored : defaultState(now)
            next = normalizeOnLoad(structuredClone(base))
            store.put(next, STATE_KEY)
          } catch {
            next = defaultState(now)
            try {
              store.put(next, STATE_KEY)
            } catch {
              // ignore, default will be returned
            }
          }
        }
        request.onerror = () => {
          next = defaultState(now)
        }
        tx.oncomplete = () => finish(next)
        tx.onabort = () => finish(next)
        tx.onerror = () => finish(next)
      } catch {
        finish(next)
      }
    })
    memoryState = state
    return { state, mode: 'idb' }
  } catch {
    memoryState = defaultState(now)
    return { state: memoryState, mode: 'memory' }
  }
}

function dispatchMemory(event: AppEvent, errorFallback = 'Ошибка хранилища'): ReduceResult {
  if (!memoryState) memoryState = defaultState(Date.now())
  try {
    const result = reduce(memoryState, event)
    memoryState = result.state
    return result
  } catch {
    return { state: memoryState, error: errorFallback, changed: false }
  }
}

function broadcastUpdate(): void {
  const current = ensureChannel()
  try {
    current?.postMessage({ type: 'state-updated' })
  } catch {
    // ignore channel errors
  }
}

export interface PersistResult {
  state: AppState
  error?: string
  changed: boolean
  storage: 'idb' | 'memory'
}

export async function dispatchPersisted(event: AppEvent): Promise<PersistResult> {
  const db = await getDb()
  if (!db) {
    const result = dispatchMemory(event)
    if (result.changed) broadcastUpdate()
    return { ...result, storage: 'memory' }
  }

  return new Promise<PersistResult>((resolve) => {
    let settled = false
    let outcome: ReduceResult | null = null
    let fallbackBase: AppState | null = memoryState

    const finish = (result: PersistResult) => {
      if (settled) return
      settled = true
      resolve(result)
    }

    let tx: IDBTransaction
    try {
      tx = db.transaction(STORE_NAME, 'readwrite')
    } catch {
      const result = dispatchMemory(event)
      if (result.changed) broadcastUpdate()
      finish({ ...result, storage: 'memory' })
      return
    }

    const store = tx.objectStore(STORE_NAME)
    try {
      const request = store.get(STATE_KEY)
      request.onsuccess = () => {
        try {
          const stored: unknown = request.result
          const current = isValidState(stored)
            ? stored
            : (memoryState ?? defaultState(Date.now()))
          fallbackBase = current
          const reduced = reduce(current, event)
          outcome = reduced
          if (reduced.changed || !isValidState(stored)) {
            store.put(reduced.state, STATE_KEY)
          }
        } catch {
          outcome = {
            state: fallbackBase ?? defaultState(Date.now()),
            error: 'Ошибка применения действия',
            changed: false,
          }
        }
      }
      request.onerror = () => {
        outcome = {
          state: fallbackBase ?? defaultState(Date.now()),
          error: 'Не удалось прочитать состояние',
          changed: false,
        }
      }
    } catch {
      outcome = {
        state: fallbackBase ?? defaultState(Date.now()),
        error: 'Ошибка транзакции IndexedDB',
        changed: false,
      }
    }

    tx.oncomplete = () => {
      const result: ReduceResult =
        outcome ?? {
          state: fallbackBase ?? defaultState(Date.now()),
          error: 'Транзакция не вернула результат',
          changed: false,
        }
      memoryState = result.state
      if (result.changed && !result.error) broadcastUpdate()
      finish({
        state: result.state,
        error: result.error,
        changed: result.changed,
        storage: 'idb',
      })
    }
    tx.onerror = () => {
      finish({
        state: memoryState ?? fallbackBase ?? defaultState(Date.now()),
        error: 'Ошибка сохранения в IndexedDB',
        changed: false,
        storage: 'idb',
      })
    }
    tx.onabort = () => {
      finish({
        state: memoryState ?? fallbackBase ?? defaultState(Date.now()),
        error: 'Транзакция IndexedDB отменена',
        changed: false,
        storage: 'idb',
      })
    }
  })
}

export async function readPersisted(): Promise<AppState | null> {
  const db = await getDb()
  if (!db) return memoryState
  try {
    const state = await new Promise<AppState | null>((resolve) => {
      let value: AppState | null = null
      try {
        const tx = db.transaction(STORE_NAME, 'readonly')
        const request = tx.objectStore(STORE_NAME).get(STATE_KEY)
        request.onsuccess = () => {
          value = isValidState(request.result) ? request.result : null
        }
        request.onerror = () => resolve(null)
        tx.oncomplete = () => resolve(value)
        tx.onerror = () => resolve(null)
        tx.onabort = () => resolve(null)
      } catch {
        resolve(null)
      }
    })
    if (state) memoryState = state
    return state
  } catch {
    return null
  }
}

export function subscribeRemote(listener: (state: AppState) => void): () => void {
  const current = ensureChannel()
  if (!current) return () => undefined
  const handler = (event: MessageEvent) => {
    if (event.data && event.data.type === 'state-updated') {
      void readPersisted().then((state) => {
        if (state) listener(state)
      })
    }
  }
  current.addEventListener('message', handler)
  return () => current.removeEventListener('message', handler)
}
