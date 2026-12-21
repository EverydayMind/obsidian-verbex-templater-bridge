import { describe, expect, it } from 'vitest'
import moment from 'moment'
import { readEnvironment } from '../src/templater/environment'
import { createBridgeRuntime } from '../src/provider/provider'
import type { MomentFactory } from '../src/templater/values'

const settings = { templates_folder: 'Templates', user_scripts_folder: 'Scripts', trigger_on_file_creation_mode: 'folder', only_trigger_for_matching_files: true, folder_templates: [{ folder: 'Notes', template: 'Templates/a.md' }], file_templates: [], ignore_folders_on_creation: [], auto_jump_to_cursor: true, startup_templates: ['missing'], templates_pairs: [['hello', 'SECRET COMMAND']] }
const app = { plugins: { plugins: { 'templater-obsidian': { manifest: { version: '2.27' }, settings } } }, loadLocalStorage: () => ({ enable_system_commands: true, trigger_on_file_creation: true }) }
const files = [{ path: 'Templates', folder: true }, { path: 'Templates/a.md', folder: false }, { path: 'Scripts/a.js', folder: false }]
const runtime = () => createBridgeRuntime({ hostSupported: () => true, savedNoteHintSupported: () => true, templaterEnabled: () => true, tools: { app, files: () => files, read: async () => '<% tp.file.title %>', resolve: () => false, moment: moment as unknown as MomentFactory } }, '1')
type P = { callTool(name: string, args?: unknown, ctx?: { signal: AbortSignal }): Promise<{ isError?: boolean; content: { text: string }[]; _meta: Record<string, unknown> }>; describe(): Promise<{ tools: Array<{ _meta: Record<string, unknown> }> }> }

describe('Templater tools', () => {
  it('validates settings and never exposes commands', () => {
    const setup = readEnvironment(app, files.map(f => f.path))
    expect(setup.userFunctions).toEqual(['a', 'hello'])
    expect(JSON.stringify(setup)).not.toContain('SECRET COMMAND')
    expect(readEnvironment({}, []).templatesFolder).toBeUndefined()
    expect(readEnvironment({ plugins: { plugins: { 'templater-obsidian': { settings: { user_scripts_folder: 1, folder_templates: [{}] } } } } }, []).folderRules).toBeUndefined()
  })
  it('reports overview, a saved file, a draft and a folder', async () => {
    const p = runtime().provider as P
    const overview = await p.callTool('templater_overview', {})
    expect(overview.content[0].text).toContain('Templates (1)')
    expect(overview.content[0].text).not.toContain('SECRET COMMAND')
    expect((await p.callTool('check_template', { path: 'Templates/a' }))._meta['dev.agentinterop/evidencePaths']).toEqual(['Templates/a.md'])
    const draft = await p.callTool('check_template', { path: 'new.md', text: '<% tp.file.title %>' })
    expect(draft.content[0].text).toContain('not saved yet')
    expect(draft._meta['dev.agentinterop/evidencePaths']).toEqual([])
    expect((await p.callTool('check_template', { path: 'Templates' })).content[0].text).toContain('Templates/a.md')
  })
  it('returns errors and exposes the saved note hint', async () => {
    const p = runtime().provider as P
    expect((await p.callTool('check_template', { path: 'missing.md' })).isError).toBe(true)
    const controller = new AbortController(); controller.abort()
    expect((await p.callTool('check_template', { path: 'a.md' }, { signal: controller.signal }))._meta['dev.agentinterop/error']).toMatchObject({ code: 'CANCELLED' })
    expect((await p.describe()).tools[0]._meta['dev.agentinterop/savedNoteTriggers']).toEqual(['<%'])
  })
})
