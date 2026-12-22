import { describe, expect, it } from 'vitest'
import generated from '../src/provider/agent-assets.generated.json'
import { createBridgeRuntime } from '../src/provider/provider'

const runtimeFor = (host: boolean) => createBridgeRuntime({ hostSupported: () => host }, '0.1.0')
type Provider = {
  describe(): Promise<{ provider: Record<string, unknown>; tools: unknown[] }>
  callTool(name: string, args?: unknown): Promise<{ isError?: boolean; _meta?: Record<string, unknown> }>
  describeAssets?: () => unknown
  readAsset?: (request: unknown) => { body: string }
}

describe('describe()', () => {
  it('offers two read-only tools only with the host advertisement', async () => {
    for (const host of [false, true]) {
      const descriptor = await (runtimeFor(host).provider as Provider).describe()
      expect(descriptor.tools).toHaveLength(host ? 2 : 0)
      for (const tool of descriptor.tools as Array<{ _meta: Record<string, unknown> }>) expect(tool._meta['dev.agentinterop/effect']).toBe('read')
      expect(Object.keys(descriptor).sort()).toEqual(['provider', 'tools'])
      expect(descriptor.provider).toMatchObject({ id: 'verbex-templater-bridge', name: 'Verbex Templater Bridge', version: '0.1.0' })
    }
  })
  it('hides tools without the host', async () => {
    const a = await (runtimeFor(false).provider as Provider).describe()
    const b = await (runtimeFor(true).provider as Provider).describe()
    expect(a.tools).toHaveLength(0)
    expect(b.tools).toHaveLength(2)
  })
  it('describes the bounded answers input', async () => {
    const descriptor = await (runtimeFor(true).provider as Provider).describe()
    expect(descriptor.tools[0]).toMatchObject({ inputSchema: { properties: { answers: { type: 'array', maxItems: 20, items: { type: 'string', maxLength: 200 } } } } })
  })
})

describe('host-only members', () => {
  it('appear only with the advertisement and follow it while running', async () => {
    let host = false
    const runtime = createBridgeRuntime({ hostSupported: () => host }, '0.1.0')
    const p = runtime.provider as Provider
    expect('describeAssets' in p).toBe(false)
    expect('readAsset' in p).toBe(false)
    host = true
    await p.describe()
    expect(Object.getOwnPropertyDescriptor(p, 'describeAssets')).toMatchObject({ value: expect.any(Function) })
    expect(Object.getOwnPropertyDescriptor(p, 'readAsset')).toMatchObject({ value: expect.any(Function) })
    host = false
    await p.describe()
    expect('describeAssets' in p).toBe(false)
  })
  it('are removed on dispose', async () => {
    const runtime = runtimeFor(true)
    const p = runtime.provider as Provider
    expect('describeAssets' in p).toBe(true)
    runtime.dispose()
    expect('describeAssets' in p).toBe(false)
    expect('readAsset' in p).toBe(false)
    await expect(p.describe()).rejects.toThrow()
  })
  it('readAsset returns the generated bodies', () => {
    const p = runtimeFor(true).provider as Provider
    expect(p.describeAssets!()).toEqual(generated.assets)
    for (const locale of ['ko', 'en'] as const)
      expect(p.readAsset!({ kind: 'skill', id: 'obsidian-templater', locale })).toEqual({
        body: (generated.bodies as Record<string, string>)[`obsidian-templater/${locale}`],
      })
  })
})

describe('callTool()', () => {
  it('answers UNKNOWN_TOOL for any name, with or without the host', async () => {
    for (const host of [false, true])
      for (const name of ['query', 'run_template', '', '__proto__', 'constructor']) {
        const result = await (runtimeFor(host).provider as Provider).callTool(name, {})
        expect(result.isError, name).toBe(true)
        expect(result._meta, name).toEqual({ 'dev.agentinterop/error': { code: 'UNKNOWN_TOOL', retryable: false } })
      }
  })
  it('answers DISPOSED after dispose', async () => {
    const runtime = runtimeFor(true)
    runtime.dispose()
    const result = await (runtime.provider as Provider).callTool('x')
    expect(result._meta).toEqual({ 'dev.agentinterop/error': { code: 'DISPOSED', retryable: false } })
  })
})
