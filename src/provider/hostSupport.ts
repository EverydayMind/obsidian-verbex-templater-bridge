import { HOST_ADVERTISEMENT, HOST_CAPABILITIES_CONTRACT, TEMPLATER_PLUGIN_ID, VERBEX_PLUGIN_ID } from './protocol'

export type HostSupport = 'supported' | 'not_found' | 'unknown'

type PluginRegistry = { plugins?: Record<string, unknown>; enabledPlugins?: Set<string> }
const registryOf = (app: unknown): PluginRegistry | undefined => {
  const registry = (app as { plugins?: PluginRegistry } | undefined)?.plugins
  return registry && typeof registry === 'object' ? registry : undefined
}

/**
 * Feature-detects the Verbex host advertisement (host-capabilities-v1 section 6) without running host code:
 * an own data property of a plugin instance, never a getter. Checked again on every call because Verbex may
 * load after this plugin.
 */
export function hostSupport(app: unknown): HostSupport {
  const plugins = registryOf(app)?.plugins
  if (!plugins || typeof plugins !== 'object') return 'unknown'
  for (const instance of Object.values(plugins)) {
    if (!instance || typeof instance !== 'object') continue
    const descriptor = Object.getOwnPropertyDescriptor(instance, HOST_ADVERTISEMENT)
    if (!descriptor || !('value' in descriptor)) continue
    const advertisement = descriptor.value as { protocol?: unknown; contracts?: unknown }
    if (
      advertisement?.protocol === 'agentinterop' &&
      Array.isArray(advertisement.contracts) &&
      advertisement.contracts.includes(HOST_CAPABILITIES_CONTRACT)
    )
      return 'supported'
  }
  return 'not_found'
}

export function supportsContract(app: unknown, contract: string): boolean {
  try {
    return Object.values(registryOf(app)?.plugins ?? {}).some(instance => {
      if (!instance || typeof instance !== 'object') return false
      const d = Object.getOwnPropertyDescriptor(instance, HOST_ADVERTISEMENT)
      const ad = d && 'value' in d ? d.value as { protocol?: unknown; contracts?: unknown } : undefined
      return ad?.protocol === 'agentinterop' && Array.isArray(ad.contracts) && ad.contracts.includes(contract)
    })
  } catch { return false }
}

export function pluginEnabled(app: unknown, id: string): boolean {
  return registryOf(app)?.enabledPlugins?.has(id) === true
}

/** True when a Verbex plugin is enabled but does not advertise host-capabilities-v1 (an older Verbex). */
export function verbexNeedsUpdate(app: unknown): boolean {
  return pluginEnabled(app, VERBEX_PLUGIN_ID) && hostSupport(app) !== 'supported'
}

export type TemplaterStatus = { state: 'missing' } | { state: 'enabled'; version?: string }

/**
 * Reads whether Templater is enabled, and its version, through the plugin registry. Display only: nothing is
 * executed and Templater's settings are not read. Never throws.
 */
export function templaterStatus(app: unknown): TemplaterStatus {
  try {
    const registry = registryOf(app)
    if (!registry?.enabledPlugins?.has(TEMPLATER_PLUGIN_ID)) return { state: 'missing' }
    const plugin = registry.plugins?.[TEMPLATER_PLUGIN_ID] as { manifest?: { version?: unknown } } | undefined
    const version = typeof plugin?.manifest?.version === 'string' ? plugin.manifest.version : undefined
    return { state: 'enabled', version }
  } catch {
    return { state: 'missing' }
  }
}

export function pickLocale(raw: unknown): 'ko' | 'en' {
  return typeof raw === 'string' && raw.toLowerCase().startsWith('ko') ? 'ko' : 'en'
}
