import { JsonObject, PLUGIN_ID } from './protocol'

/**
 * describe(): this is a Skill-only provider. The tool list is always empty, with or without a host
 * advertisement, and never depends on whether Templater is enabled (approval digest stability).
 */
export function buildDescriptor(version: string): JsonObject {
  return {
    provider: {
      id: PLUGIN_ID,
      name: 'Verbex Templater Bridge',
      version,
      description: 'A guide to Templater templates and tp.* syntax for the Verbex AI agent. It runs no templates and offers no tools.',
    },
    tools: [],
  }
}
