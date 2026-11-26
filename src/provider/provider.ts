import { describeAgentAssets, readAgentAsset } from './agentSkills'
import { buildDescriptor } from './descriptor'
import { InvocationContext, JsonObject, META_ERROR, ToolResult } from './protocol'

export type BridgePorts = {
  /** True while a host advertising host-capabilities-v1 is loaded. Read on every call. */
  hostSupported(): boolean
}

export type BridgeRuntime = {
  provider: Record<string, unknown>
  /** Adds or removes the host-only members to match the host advertisement. Idempotent. */
  syncHostMembers(): boolean
  dispose(): void
}

const HOST_MEMBERS = ['describeAssets', 'readAsset']

function errorResult(code: string, message: string, retryable = false): ToolResult {
  return { isError: true, content: [{ type: 'text', text: message }], _meta: { [META_ERROR]: { code, retryable } } }
}

export function createBridgeRuntime(ports: BridgePorts, version: string): BridgeRuntime {
  let disposed = false
  const provider: Record<string, unknown> = {
    protocol: 'agentinterop',
    protocolVersion: 1,
    async describe(): Promise<JsonObject> {
      if (disposed) throw new Error('Provider disposed')
      // Verbex may have loaded after this plugin: re-check at every describe().
      syncHostMembers()
      return JSON.parse(JSON.stringify(buildDescriptor(version))) as JsonObject
    },
    // There are no tools. Whatever name is asked for, it is unknown.
    async callTool(name: string, _args?: unknown, _ctx?: InvocationContext): Promise<ToolResult> {
      if (disposed) return errorResult('DISPOSED', 'Verbex Templater Bridge is shutting down.')
      return errorResult('UNKNOWN_TOOL', `Unknown tool "${String(name)}". This provider offers no tools.`)
    },
    async dispose(): Promise<void> {
      disposed = true
      for (const member of HOST_MEMBERS) Reflect.deleteProperty(provider, member)
    },
  }

  function syncHostMembers(): boolean {
    const supported = !disposed && ports.hostSupported()
    const present = Object.getOwnPropertyDescriptor(provider, 'describeAssets') !== undefined
    if (supported && !present) {
      // Own data properties, never getters: the host reads them without running provider code.
      Object.defineProperty(provider, 'describeAssets', {
        value: () => {
          if (disposed) throw new Error('Provider disposed')
          return describeAgentAssets()
        },
        enumerable: true,
        writable: true,
        configurable: true,
      })
      Object.defineProperty(provider, 'readAsset', {
        value: (request: unknown) => {
          if (disposed) throw new Error('Provider disposed')
          return readAgentAsset(request)
        },
        enumerable: true,
        writable: true,
        configurable: true,
      })
    } else if (!supported && present) {
      for (const member of HOST_MEMBERS) Reflect.deleteProperty(provider, member)
    }
    return supported
  }

  syncHostMembers()
  return {
    provider,
    syncHostMembers,
    dispose() {
      disposed = true
      for (const member of HOST_MEMBERS) Reflect.deleteProperty(provider, member)
    },
  }
}
