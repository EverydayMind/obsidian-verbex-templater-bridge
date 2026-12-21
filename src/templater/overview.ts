import type { Setup } from './environment'
import { isInside, quote, type FileEntry } from './paths'

export const MAX_OVERVIEW_CHARS = 6000
const MAX_SETTINGS_CHARS = 4000
const MAX_LISTED = 40
const UNKNOWN = 'unknown (this Templater version stores it differently)'
const MODES = { none: 'None', folder: 'Folder templates', regex: 'File regex templates' } as const

const onOff = (value: boolean | undefined) => (value === undefined ? UNKNOWN : value ? 'on' : 'off')
const some = (values: string[]) => values.slice(0, MAX_LISTED).join(', ') + (values.length > MAX_LISTED ? ` and ${values.length - MAX_LISTED} more` : '')
const list = (values: string[]) => some(values.map((value) => quote(value)))

/** Settings and file names only: this text never contains note content or the text of a system command. */
export function overviewText(setup: Setup, files: FileEntry[]): string {
  const missing = (template: string) => (files.some((f) => !f.folder && (f.path === template || f.path === `${template}.md`)) ? '' : ' (file not found)')
  const folder = setup.templatesFolder
  const templates = folder ? files.filter((f) => !f.folder && /\.md$/i.test(f.path) && isInside(f.path, folder)).map((f) => f.path).sort() : []
  const lines = [`Templater ${setup.version ?? UNKNOWN}.`]
  if (folder === undefined) lines.push(`Template folder: ${UNKNOWN}.`)
  else if (folder === '') lines.push('Template folder: not set (Settings → Templater → "Template folder location"). Ask the user where new templates should go.')
  else lines.push(`Template folder: ${quote(folder)}. New templates go there.`)
  lines.push(
    setup.scriptsFolder === undefined
      ? `User script folder: ${UNKNOWN}.`
      : setup.scriptsFolder === ''
        ? 'User script folder: not set, so there are no script functions under tp.user.'
        : `User script folder: ${quote(setup.scriptsFolder)}. Functions: ${setup.scripts?.length ? some(setup.scripts.map((name) => `tp.user.${name}`)) : 'none'}.`,
  )
  if (setup.names?.length) lines.push(`System command functions: ${some(setup.names.map((name) => `tp.user.${name}`))}; enabled: ${onOff(setup.system)}.`)

  const ruleLines: string[] = []
  const rule = (label: string, rules: Record<string, unknown>[] | undefined, key: string) => {
    if (rules === undefined) ruleLines.push(`- ${label}: ${UNKNOWN}`)
    else for (const r of rules) ruleLines.push(`- ${label}: ${quote(r[key])} -> ${quote(r.template)}${missing(String(r.template))}`)
  }
  rule('Folder template', setup.folderRules, 'folder')
  rule('File regex template', setup.fileRules, 'regex')
  lines.push(`Runs by itself on new notes ("Trigger Templater on new file creation"): ${onOff(setup.trigger)}.`)
  if (setup.trigger) {
    lines.push(`"Template matching mode": ${setup.mode === undefined ? UNKNOWN : MODES[setup.mode]}.`)
    lines.push(
      setup.onlyMatching && setup.mode !== 'none'
        ? 'Only new notes that match a rule are processed.'
        : 'A new note outside the template folder that contains <% %> code is run immediately, also a note you create.',
    )
    if (setup.ignored?.length) lines.push(`"Excluded folders": ${list(setup.ignored.map((r) => String(r.folder)))}.`)
  }
  if (ruleLines.length) lines.push(setup.trigger ? 'Rules (used for new notes with an empty body):' : 'Rules (not used while the setting above is off):', ...ruleLines.slice(0, MAX_LISTED))
  if (ruleLines.length > MAX_LISTED) lines.push(`- ${ruleLines.length - MAX_LISTED} more rules not shown`)
  lines.push(`"Automatic jump to cursor": ${onOff(setup.jump)}.`)
  if (setup.startup?.length) lines.push(`Startup templates: ${some(setup.startup.map((path) => quote(path) + missing(path)))}; enabled: ${onOff(setup.startupEnabled)}.`)
  const settings = lines.join('\n')
  if (settings.length > MAX_SETTINGS_CHARS) lines.splice(0, lines.length, settings.slice(0, MAX_SETTINGS_CHARS), '(more settings not shown)')
  if (!folder) return lines.join('\n')

  lines.push(`Templates (${templates.length}):`)
  let used = lines.join('\n').length + 80
  let shown = 0
  for (const path of templates) {
    if (shown >= 100 || used + path.length + 3 > MAX_OVERVIEW_CHARS) break
    lines.push(`- ${path}`)
    used += path.length + 3
    shown++
  }
  if (shown < templates.length) lines.push(`${templates.length - shown} more templates not shown.`)
  return lines.join('\n')
}
