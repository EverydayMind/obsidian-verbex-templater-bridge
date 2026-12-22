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
  const templates = folder ? files.filter((f) => !f.folder && /\.(?:md|base|canvas)$/i.test(f.path) && isInside(f.path, folder)).map((f) => f.path).sort() : []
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

  const ruleLines = (rules: Record<string, unknown>[] | undefined, key: string) =>
    rules?.map((r) => `- ${quote(r[key])} -> ${quote(r.template)}${missing(String(r.template))}`)
  const rules = (mode: 'folder' | 'regex', found: string[] | undefined) => {
    const label = `"${MODES[mode]}"`
    if (found === undefined) lines.push(`${label}: ${UNKNOWN}.`)
    if (!found?.length) return
    const used = setup.trigger && setup.mode === mode
    lines.push(`${label} rules (${used ? 'used for new notes with an empty body' : 'saved, but not used with the settings above'}):`, ...found.slice(0, MAX_LISTED))
    if (found.length > MAX_LISTED) lines.push(`- ${found.length - MAX_LISTED} more rules not shown`)
  }
  lines.push(`Runs by itself on new notes ("Trigger Templater on new file creation"): ${onOff(setup.trigger)}.`)
  if (setup.trigger) {
    lines.push(`"Template matching mode": ${setup.mode === undefined ? UNKNOWN : MODES[setup.mode]}.`)
    lines.push(
      setup.onlyMatching && setup.mode !== 'none'
        ? 'Only new notes that match a rule are processed.'
        : `A new note outside the template folder that contains Templater tags is run the moment it is created, ${setup.ignored?.length ? 'unless it is in an excluded folder below, ' : ''}also a note you create; an empty tag becomes the word "undefined". In a note that only shows code examples, write each expression without its tags, for example tp.date.now("YYYY-MM-DD"), and do not write the tag marks themselves anywhere in that note, also not in a sentence about them. Tell the user why in the chat.`,
    )
    if (setup.ignored?.length) lines.push(`"Excluded folders": ${list(setup.ignored.map((r) => String(r.folder)))}.`)
  }
  rules('folder', ruleLines(setup.folderRules, 'folder'))
  rules('regex', ruleLines(setup.fileRules, 'regex'))
  lines.push(`"Automatic jump to cursor": ${onOff(setup.jump)}. "Jump to note content after creating note": ${onOff(setup.jumpAfterName)}.`)
  if (setup.startup?.length) lines.push(`Startup templates: ${some(setup.startup.map((path) => quote(path) + missing(path)))}; enabled: ${onOff(setup.startupEnabled)}.`)
  const settings = lines.join('\n')
  if (settings.length > MAX_SETTINGS_CHARS) lines.splice(0, lines.length, settings.slice(0, MAX_SETTINGS_CHARS), '(more settings not shown)')
  if (!folder) return lines.join('\n')

  lines.push(templates.length ? `Templates (${templates.length}), names already in use:` : 'Templates: none yet.')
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
