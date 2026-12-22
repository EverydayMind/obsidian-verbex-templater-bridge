import type { Action, Problem, Report } from './check'
import type { Setup } from './environment'
import { cursorStops } from './cursors'
import { isInside, quote } from './paths'

export const MAX_REPORT_CHARS = 12_000

const isProblem = (p: Problem) => p.severity !== 'info'
const count = (problems: Problem[], severity: Problem['severity']) => problems.filter((p) => p.severity === severity).length
export const totals = (problems: Problem[]) => `${count(problems, 'error')} error(s), ${count(problems, 'warning')} warning(s)`

/** One action in words. `code` is the source of a value that reading the code cannot determine. */
export function describeAction(action: Action): string {
  const given = (value: unknown) => (value === undefined ? (action.code ? `the result of ${quote(action.code)}` : 'a value set while it runs') : quote(value))
  switch (action.type) {
    case 'asks':
      if (Array.isArray(action.options)) return `asks the user to choose from ${action.options.slice(0, 12).map((o) => quote(o, 40)).join(', ')}`
      if (action.name === 'prompt') return `asks the user for text: ${given(action.value)}${action.default === undefined ? '' : ` (default ${quote(action.default)})`}`
      return 'asks the user to choose from a list made while it runs'
    case 'renames': return `renames the note to ${given(action.value)}`
    case 'moves_to': return `moves the note to ${given(action.value)}`
    case 'moves_other': return `moves another note to ${given(action.value)}`
    case 'creates_note': return `creates another note named ${given(action.value)}`
    case 'includes': return `inserts the content of ${given(action.value)}`
    case 'reads_clipboard': return 'reads the clipboard'
    case 'network': return `sends a network request to ${given(action.url)}`
    case 'changes_note': return `changes this note (${String(action.method)})`
    case 'changes_vault': return `changes or deletes files in the vault (${String(action.method)})`
    case 'reads_vault': return `reads the vault (${String(action.method)})`
    case 'runs_command': return `runs the Obsidian command ${given(action.command)}`
    case 'user_script': return `runs the user function tp.user.${String(action.name)}`
    default: return 'runs code that cannot be followed by reading it'
  }
}

/** Actions that reach outside the new note: a folder check must not list such a file as only "no problems". */
const REACHES_OUT = ['network', 'changes_vault', 'moves_other', 'creates_note', 'runs_command', 'unreadable_code']
/** Told beside them, because they show what may be sent or changed. */
const TOLD_WITH_IT = ['reads_vault', 'reads_clipboard']
const MAX_TOLD = 6
const MAX_ACTION_CHARS = 240

/** What a template does outside the new note, in one line, or undefined when it does nothing of the kind. */
export function outsideActions(actions: Action[]): string | undefined {
  const lines = (types: string[]) => actions.filter((a) => types.includes(a.type)).map((a) => {
      const text = describeAction(a)
      return `line ${a.line} ${text.length > MAX_ACTION_CHARS ? `${text.slice(0, MAX_ACTION_CHARS)}…` : text}`
    })
  const main = lines(REACHES_OUT)
  if (!main.length) return undefined
  const told = [...new Set([...main, ...lines(TOLD_WITH_IT)])]
  return told.slice(0, MAX_TOLD).join('; ') + (told.length > MAX_TOLD ? `; and ${told.length - MAX_TOLD} more` : '')
}

/** The user functions a template runs: their files are not read by the check. */
export const userFunctionsOf = (actions: Action[]): string[] => [...new Set(actions.filter((a) => a.type === 'user_script').map((a) => `tp.user.${String(a.name)}`))]

export function problemLine(p: Problem): string {
  return `- line ${p.line} [${p.severity}] ${quote(p.snippet, 80)} - ${p.message}`
}

export type ReportContext = { path: string; text: string; draft: boolean; saved: boolean; setup: Setup; now: string }

export function reportText(report: Report, context: ReportContext): string {
  const { path, setup } = context
  const inTemplates = isInside(path, setup.templatesFolder)
  const commands = (context.text.match(/<%/g) ?? []).length
  const problems = report.problems.filter(isProblem)
  const notes = report.problems.filter((p) => !isProblem(p))
  const state = context.saved ? (context.draft ? ' (draft text, not the saved content)' : '') : ' (draft, not saved yet)'
  const head = [`${path}${state}: ${commands} template command(s). ${problems.length ? `${totals(problems)}.` : 'No problems found by reading the code. The template was not run.'}`]
  if (!commands) return `${head[0]}\nThere is no Templater code in it, so Templater has nothing to do here.`
  if (setup.templatesFolder && !inTemplates) {
    head.push(`This is not in the template folder ${quote(setup.templatesFolder)}. In an ordinary note <% %> code stays as text until the user runs "Templater: Replace templates in the active file".`)
  }
  const sections: string[][] = [
    head,
    problems.length ? ['Problems:', ...problems.map(problemLine)] : [],
    notes.length ? ['Notes:', ...notes.map(problemLine)] : [],
  ]
  const actions = report.actions.length
    ? [
        'When the user runs it, it:',
        ...[...new Set(report.actions.map((a) => `- line ${a.line}: ${describeAction(a)}`))],
        ...(report.actions.some((a) => a.type === 'unreadable_code') ? ['This list comes from reading the code; code it cannot follow may do more.'] : []),
      ]
    : []
  const values = report.values.length ? [`Values if it runs now (${context.now}):`, ...report.values.map((v) => `- line ${v.line}: ${quote(v.code)} = ${quote(v.value)}`)] : []
  if (inTemplates && /\btp\.file\.(?:title|folder|path)\b/.test(context.text)) values.push("Values that use the file name are not shown: they depend on the new note's name.")
  const fix = context.draft ? 'Fix these lines in the draft and check it again before saving.' : 'To fix the file, change these lines with replace_in_file, then check again.'
  const end = problems.length ? [fix] : []
  const build = (...parts: string[][]) => [...sections, ...parts, end].flat().join('\n')
  const cursors = cursorStops(context.text, setup.jump, setup.jumpAfterName, report.problems.some((p) => p.severity === 'error'))
  const full = build(actions, cursors, values)
  if (full.length <= MAX_REPORT_CHARS) return full
  const noValues = build(actions, cursors, ['(Values left out: the result is too long.)'])
  if (noValues.length <= MAX_REPORT_CHARS) return noValues
  const noActions = build(['(What it does, its cursor stops and its values left out: the result is too long.)'])
  if (noActions.length <= MAX_REPORT_CHARS) return noActions
  return `${noActions.slice(0, MAX_REPORT_CHARS - 200).replace(/\n[^\n]*$/, '')}\n(More problems left out: the result is too long. Fix these first, then check again.)`
}
