import { describe, expect, it } from 'vitest'
import { templaterStatus, hostSupport, pickLocale, verbexNeedsUpdate } from '../src/provider/hostSupport'
import { HOST_ADVERTISEMENT } from '../src/provider/protocol'

const advertising = (value: unknown, asGetter = false) => {
  const instance = {}
  Object.defineProperty(
    instance,
    HOST_ADVERTISEMENT,
    asGetter ? { get: () => value, enumerable: false } : { value, enumerable: false },
  )
  return instance
}
const good = { protocol: 'agentinterop', contracts: ['host-capabilities-v1'], hostVersion: '1.0.0' }
const app = (plugins: Record<string, unknown>, enabled = Object.keys(plugins)) => ({ plugins: { plugins, enabledPlugins: new Set(enabled) } })

describe('hostSupport', () => {
  it('supported only for an own data property with the contract listed', () => {
    expect(hostSupport(app({ verbex: advertising(good) }))).toBe('supported')
    expect(hostSupport(app({ verbex: advertising({ ...good, contracts: ['other'] }) }))).toBe('not_found')
    expect(hostSupport(app({ verbex: advertising({ ...good, protocol: 'x' }) }))).toBe('not_found')
    expect(hostSupport(app({ verbex: advertising({ ...good, contracts: 'host-capabilities-v1' }) }))).toBe('not_found')
    expect(hostSupport(app({ verbex: {} }))).toBe('not_found')
  })
  it('never runs a getter', () => {
    let ran = false
    const instance = {}
    Object.defineProperty(instance, HOST_ADVERTISEMENT, { get: () => ((ran = true), good) })
    expect(hostSupport(app({ verbex: instance }))).toBe('not_found')
    expect(ran).toBe(false)
    expect(hostSupport(app({ verbex: advertising(good, true) }))).toBe('not_found')
  })
  it('is unknown without a plugin registry', () => {
    expect(hostSupport(undefined)).toBe('unknown')
    expect(hostSupport({})).toBe('unknown')
  })
})

describe('verbexNeedsUpdate', () => {
  it('is true only when Verbex is enabled but does not advertise', () => {
    expect(verbexNeedsUpdate(app({ verbex: {} }))).toBe(true)
    expect(verbexNeedsUpdate(app({ verbex: advertising(good) }))).toBe(false)
    expect(verbexNeedsUpdate(app({ verbex: {} }, []))).toBe(false)
    expect(verbexNeedsUpdate(app({ 'templater-obsidian': {} }))).toBe(false)
    expect(verbexNeedsUpdate({})).toBe(false)
  })
})

describe('templaterStatus', () => {
  it('reports missing or enabled with the version, and never throws', () => {
    expect(templaterStatus(app({}, []))).toEqual({ state: 'missing' })
    expect(templaterStatus(app({ 'templater-obsidian': { manifest: { version: '2.9.4' } } }, []))).toEqual({ state: 'missing' })
    expect(templaterStatus(app({ 'templater-obsidian': { manifest: { version: '2.9.4' } } }))).toEqual({ state: 'enabled', version: '2.9.4' })
    expect(templaterStatus(app({ 'templater-obsidian': {} }))).toEqual({ state: 'enabled', version: undefined })
    const hostile = { plugins: { get enabledPlugins(): never { throw new Error('x') } } }
    expect(templaterStatus(hostile)).toEqual({ state: 'missing' })
    expect(templaterStatus(undefined)).toEqual({ state: 'missing' })
  })
})

describe('pickLocale', () => {
  it('maps Obsidian language codes', () => {
    expect(pickLocale('ko')).toBe('ko')
    expect(pickLocale('KO-KR')).toBe('ko')
    expect(pickLocale('en')).toBe('en')
    expect(pickLocale('ja')).toBe('en')
    expect(pickLocale(undefined)).toBe('en')
  })
})
