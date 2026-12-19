import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { apply, as, baseState } from '../helpers'

describe('CASES №22: чистота стека и ядра', () => {
  it('Vue 3 + TS без Pinia/Redux; ядро чистое, без Date.now/Math.random/DOM/storage', () => {
    const pkg = JSON.parse(
      readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url)), 'utf8'),
    ) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> }
    const allDeps = {
      ...(pkg.dependencies ?? {}),
      ...(pkg.devDependencies ?? {}),
    }
    expect(allDeps.vue ?? allDeps['vue']).toBeTruthy()
    expect(Object.keys(allDeps).some((name) => /pinia|redux|vuex/i.test(name))).toBe(false)

    const coreDir = fileURLToPath(new URL('../../src/core', import.meta.url))
    const files = readdirSync(coreDir).filter((name) => name.endsWith('.ts'))
    expect(files.length).toBeGreaterThan(5)
    const forbidden =
      /\bDate\.now\b|\bMath\.random\b|\blocalStorage\b|\bsessionStorage\b|\bdocument\.|\bwindow\.|\bfetch\s*\(|\bXMLHttpRequest\b|\bBroadcastChannel\b|\bsetTimeout\b|\bsetInterval\b|\bindexedDB\b|\basync\s|\bawait\s|\bfrom\s+['"]vue['"]/
    for (const file of files) {
      const source = readFileSync(join(coreDir, file), 'utf8')
      expect(source, `ядро ${file} должно быть чистой функцией state+event`).not.toMatch(forbidden)
    }

    const idbSource = readFileSync(
      fileURLToPath(new URL('../../src/storage/idb.ts', import.meta.url)),
      'utf8',
    )
    expect(idbSource).toContain('indexedDB')
    expect(idbSource).toContain('async')
    expect(idbSource).toContain("'readwrite'")

    // Редьюсер не мутирует входное состояние; время и actor берутся из состояния.
    const base = baseState()
    const snapshot = structuredClone(base)
    const next = apply(as(base, 'borya'), {
      type: 'CLAIM_FLAVOR_SLICE',
      flavor: 'pepperoni',
    })
    expect(base).toEqual(snapshot)
    expect(next).not.toBe(base)
    expect(next.gathering.claims[0]?.ownerId).toBe('borya')
    expect(next.gathering.claims[0]?.claimedAt).toBe(next.now)

    const shifted = baseState()
    shifted.now += 12345
    const fromShifted = apply(as(shifted, 'vera'), {
      type: 'CLAIM_FLAVOR_SLICE',
      flavor: 'margherita',
    })
    expect(fromShifted.gathering.claims[0]?.ownerId).toBe('vera')
    expect(fromShifted.gathering.claims[0]?.claimedAt).toBe(shifted.now)
  })
})
