import { describeAgentAssets, readAgentAsset } from './agentSkills'
import { buildDescriptor, TOOL_NAMES } from './descriptor'
import { InvocationContext, JsonObject, META_ERROR, ToolResult } from './protocol'
import { readEnvironment } from '../templater/environment'
import { overviewText } from '../templater/overview'
import { checkTemplateTool, ToolError, type ToolPorts } from '../templater/tools'

export type BridgePorts = {
  /** True while a host advertising host-capabilities-v1 is loaded. Read on every call. */
  hostSupported(): boolean
  savedNoteHintSupported?(): boolean
  templaterEnabled?(): boolean
  locale?(): 'ko' | 'en'
  tools?: ToolPorts
}

export type BridgeRuntime = {
  provider: Record<string, unknown>
  /** Adds or removes the host-only members to match the host advertisement. Idempotent. */
  syncHostMembers(): boolean
  dispose(): void
}

const HOST_MEMBERS = ['describeAssets', 'readAsset', 'toolAvailability']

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
      return JSON.parse(JSON.stringify(buildDescriptor(version, ports.hostSupported(), ports.savedNoteHintSupported?.() === true))) as JsonObject
    },
    async callTool(name: string, args?: unknown, ctx?: InvocationContext): Promise<ToolResult> {
      if (disposed) return errorResult('DISPOSED', 'Verbex Templater Bridge is shutting down.')
      if (!TOOL_NAMES.includes(name as typeof TOOL_NAMES[number])) return errorResult('UNKNOWN_TOOL', 'This bridge offers check_template and templater_overview.')
      if (ctx?.signal?.aborted) return errorResult('CANCELLED', 'The call was cancelled.')
      if (!ports.hostSupported()) return errorResult('HOST_UNSUPPORTED', 'Update Verbex to use Verbex Templater Bridge.')
      try {
        const disabled = () => errorResult('TEMPLATER_DISABLED', 'Templater is turned off or still starting. Ask the user to turn it on in Settings → Community plugins.', true)
        if (!ports.templaterEnabled?.() || !ports.tools) return disabled()
        const files = ports.tools.files()
        const setup = readEnvironment(ports.tools.app, files.map((f) => f.path))
        if (!setup.readable) return disabled()
        if (name === 'templater_overview' && args != null && (typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length)) return errorResult('INVALID_ARGUMENT', 'templater_overview takes no input. Call it with {}.')
        const result = name === 'templater_overview' ? { text: overviewText(setup, files), evidence: [] } : await checkTemplateTool(ports.tools, setup, args, () => disposed || ctx?.signal?.aborted === true)
        if (ctx?.signal?.aborted) return errorResult('CANCELLED', 'The call was cancelled.')
        if (disposed) return errorResult('DISPOSED', 'Verbex Templater Bridge is shutting down.')
        return { content: [{ type: 'text', text: result.text }], _meta: { 'dev.agentinterop/evidencePaths': result.evidence } }
      } catch (error) {
        return error instanceof ToolError ? errorResult(error.code, error.message) : errorResult('INTERNAL', 'The bridge could not finish. Check that the file opens in Obsidian, then call the tool again.')
      }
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
      Object.defineProperty(provider, 'toolAvailability', {
        value: () => {
          let available = false
          try { available = !!ports.templaterEnabled?.() && !!ports.tools && readEnvironment(ports.tools.app, []).readable } catch { /* unavailable */ }
          const reason = ports.locale?.() === 'ko' ? 'Templater가 꺼져 있거나 설정을 읽을 수 없습니다.' : 'Templater is turned off or its settings cannot be read.'
          return { version: 1, unavailable: available ? [] : TOOL_NAMES.map(name => ({ name, reason })) }
        }, enumerable: true, writable: true, configurable: true,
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
