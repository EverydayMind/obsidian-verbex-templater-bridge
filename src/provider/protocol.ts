/** agentinterop v1 constants shared by the provider modules. No Obsidian imports. */

export const AGENT_CAPABILITY_PROVIDER = Symbol.for('dev.agentinterop.capability-provider')
export const HOST_ADVERTISEMENT = Symbol.for('dev.agentinterop.host')
export const PROVIDERS_CHANGED_EVENT = 'agentinterop:providers-changed'
export const HOST_CAPABILITIES_CONTRACT = 'host-capabilities-v1'

export const PLUGIN_ID = 'verbex-templater-bridge'
export const TEMPLATER_PLUGIN_ID = 'templater-obsidian'
export const VERBEX_PLUGIN_ID = 'verbex'

export const META_ERROR = 'dev.agentinterop/error'

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
export type JsonObject = { [key: string]: Json }

export type ToolResult = {
  content: Array<{ type: 'text'; text: string }>
  isError?: boolean
  _meta?: JsonObject
}

/** The part of the host invocation context this provider reads. */
export type InvocationContext = { signal?: AbortSignal }

