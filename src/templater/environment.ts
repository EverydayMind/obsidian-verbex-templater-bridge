import { isInside } from './paths'

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj | undefined => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Obj : undefined
const str = (v: unknown): string | undefined => typeof v === 'string' ? v : undefined
const bool = (v: unknown): boolean | undefined => typeof v === 'boolean' ? v : undefined
const strings = (v: unknown): string[] | undefined => Array.isArray(v) && v.every(x => typeof x === 'string') ? v : undefined
const rules = (v: unknown, keys: string[]): Obj[] | undefined => Array.isArray(v) && v.every(x => obj(x) && keys.every(k => typeof obj(x)?.[k] === 'string')) ? v as Obj[] : undefined

export type Setup = ReturnType<typeof readEnvironment>
export function readEnvironment(app: unknown, files: string[]) {
  let plugin: Obj | undefined, settings: Obj | undefined, local: Obj | undefined
  let localKnown = false
  try {
    const a = obj(app)
    plugin = obj(obj(obj(a?.plugins)?.plugins)?.['templater-obsidian'])
    settings = obj(plugin?.settings)
    const load = a?.loadLocalStorage
    const stored: unknown = typeof load === 'function' ? load.call(app, 'templater-local-settings') : undefined
    local = obj(stored)
    localKnown = stored === null || local !== undefined
  } catch { /* unknown fields */ }
  const folder = str(settings?.user_scripts_folder)
  const pairs = settings?.templates_pairs
  const names = Array.isArray(pairs) && pairs.every(p => Array.isArray(p) && p.length === 2 && p.every((x: unknown) => typeof x === 'string')) ? (pairs as string[][]).map(p => p[0]) : undefined
  /** Kept per device; older versions kept it in the plugin settings. Not stored means off, not readable means unknown. */
  const localBool = (key: string) => {
    if (local?.[key] !== undefined) return bool(local[key])
    return bool(settings?.[key]) ?? (localKnown ? false : undefined)
  }
  const system = localBool('enable_system_commands')
  const scripts = folder === undefined ? undefined : folder === '' ? [] : files.filter(p => isInside(p, folder) && /\.js$/i.test(p)).map(p => (p.split('/').pop() ?? '').replace(/\.js$/i, ''))
  const userFunctions = scripts && (system === false || system === true && names) ? [...new Set([...scripts, ...(system ? names ?? [] : [])])].sort() : undefined
  const mode = settings?.trigger_on_file_creation_mode
  const knownMode: 'none' | 'folder' | 'regex' | undefined = mode === 'none' || mode === 'folder' || mode === 'regex' ? mode : undefined
  return {
    readable: !!settings, version: str(obj(plugin?.manifest)?.version), templatesFolder: str(settings?.templates_folder), scriptsFolder: folder,
    mode: knownMode,
    onlyMatching: bool(settings?.only_trigger_for_matching_files), folderRules: rules(settings?.folder_templates, ['folder', 'template']), fileRules: rules(settings?.file_templates, ['regex', 'template']),
    ignored: rules(settings?.ignore_folders_on_creation, ['folder']), jump: bool(settings?.auto_jump_to_cursor), jumpAfterName: bool(settings?.jump_to_cursor_after_file_name), startup: strings(settings?.startup_templates), names,
    trigger: localBool('trigger_on_file_creation'), startupEnabled: localBool('enable_startup_templates'), system, scripts, userFunctions,
  }
}
