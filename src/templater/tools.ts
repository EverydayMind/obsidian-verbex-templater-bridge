import { checkTemplate, type Report } from './check'
import type { Setup } from './environment'
import { cleanPath, isInside, quote, type FileEntry } from './paths'
import { MAX_REPORT_CHARS, outsideActions, problemLine, reportText, totals, userFunctionsOf } from './report'
import type { MomentFactory } from './values'

export type ToolPorts = {
  app: unknown
  files: () => FileEntry[]
  read: (path: string) => Promise<string>
  resolve: (link: string, path: string) => boolean
  /** Whether a bare name exists in the window the template runs in. */
  isGlobal?: (name: string) => boolean
  moment: MomentFactory
}
export type ToolErrorCode = 'INVALID_ARGUMENT' | 'NOT_FOUND' | 'SOURCE_LIMIT' | 'CANCELLED'
export class ToolError extends Error {
  constructor(readonly code: ToolErrorCode, message: string) {
    super(message)
  }
}
export type ToolOutput = { text: string; evidence: string[] }

const MAX_TEXT_CHARS = 60_000
const MAX_SOURCE_CHARS = 500_000
const MAX_FOLDER_FILES = 100
const MAX_LEFT_OUT_CHARS = 1500
const MAX_OUTSIDE_CHARS = 3000
const MAX_NAMES_CHARS = 1000
const EXAMPLE = '{"path":"Templates/Meeting.md"}'

function parseArgs(args: unknown): { path: string; text?: string; answers?: string[] } {
  const reject = (message: string): never => {
    throw new ToolError('INVALID_ARGUMENT', `${message} Example: ${EXAMPLE}`)
  }
  if (!args || typeof args !== 'object' || Array.isArray(args)) return reject('path is required.')
  const { path, text, answers, ...rest } = args as Record<string, unknown>
  const extra = Object.keys(rest)[0]
  if (extra !== undefined) return reject(`Unknown argument ${quote(extra)}. Allowed: path, text, answers.`)
  if (typeof path !== 'string' || !cleanPath(path) || path.length > 512) return reject('path must be the vault path of a .md file or a folder.')
  if (cleanPath(path).split('/').some((part) => part === '..' || part === '.')) return reject('path must not contain "." or ".." parts.')
  if (text !== undefined && typeof text !== 'string') return reject('text must be a string.')
  if (typeof text === 'string' && text.length > MAX_TEXT_CHARS) return reject('text is longer than 60,000 characters. Save the template and check it by path.')
  if (answers !== undefined && (!Array.isArray(answers) || answers.length > 20 || answers.some((a) => typeof a !== 'string' || a.length > 200))) return reject('answers must be an array of at most 20 strings, each at most 200 characters.')
  return { path: cleanPath(path), text, answers: answers as string[] | undefined }
}

const linkTarget = (link: string) => link.replace(/^\[\[|\]\]$/g, '').split('|')[0].split('#')[0].split('^')[0].trim()

export async function checkTemplateTool(ports: ToolPorts, setup: Setup, args: unknown, stopped: () => boolean = () => false): Promise<ToolOutput> {
  const input = parseArgs(args)
  const files = ports.files()
  const found = files.find((f) => f.path === input.path) ?? files.find((f) => !f.folder && f.path === `${input.path}.md`)
  const path = found?.path ?? input.path
  const isMarkdown = /\.md$/i.test(path)
  if (!found && !(input.text !== undefined && isMarkdown)) throw notFound(path, files)
  if (found?.folder && input.answers !== undefined) throw new ToolError('INVALID_ARGUMENT', `answers cannot be used with a folder. Example: ${EXAMPLE}`)
  if (found?.folder && input.text !== undefined) throw new ToolError('INVALID_ARGUMENT', 'text cannot be used with a folder. Give the path of the .md file the draft is for.')
  if (found && !found.folder && !isMarkdown) throw new ToolError('INVALID_ARGUMENT', `${quote(path)} is not a Markdown (.md) file or a folder.`)

  const now = ports.moment()
  const check = (file: string, text: string, answers?: string[]): Report => {
    const env = {
      notePath: file,
      now: ports.moment,
      moment: ports.moment,
      userFunctions: setup.userFunctions,
      scriptsFolder: setup.scriptsFolder,
      isGlobal: ports.isGlobal,
      resolveLink: (link: string) => linkTarget(link) === '' || ports.resolve(linkTarget(link), file),
      titleKnown: !isInside(file, setup.templatesFolder),
    }
    try {
      return checkTemplate(text, env, answers)
    } catch (error) {
      if (error instanceof RangeError) throw new ToolError('SOURCE_LIMIT', `The code in ${quote(file)} is nested too deeply to check.`)
      throw error
    }
  }
  if (found?.folder) return checkFolder(ports, path, files, check, stopped)

  const text = input.text ?? (await ports.read(path))
  if (stopped()) throw cancelled()
  if (text.length > MAX_SOURCE_CHARS) throw new ToolError('SOURCE_LIMIT', `${quote(path)} is longer than 500,000 characters.`)
  const context = { path, text, draft: input.text !== undefined, saved: found !== undefined, setup, now: now.format('YYYY-MM-DD HH:mm') }
  return { text: reportText(check(path, text), context, input.answers === undefined ? undefined : { answers: input.answers, report: check(path, text, input.answers) }), evidence: found ? [path] : [] }
}

const cancelled = () => new ToolError('CANCELLED', 'The call was cancelled.')

function notFound(path: string, files: FileEntry[]): ToolError {
  const name = (value: string) => (value.split('/').pop() ?? '').replace(/\.md$/i, '').toLowerCase()
  const similar = files.filter((f) => name(f.path) === name(path)).slice(0, 5).map((f) => quote(f.path))
  const next = similar.length ? ` Existing paths with that name: ${similar.join(', ')}.` : ' Call templater_overview to see the template folder and its templates.'
  return new ToolError('NOT_FOUND', `${quote(path)} does not exist in the vault.${next}`)
}

/** A line of paths with their number; paths that do not fit are counted, never cut. */
function names(label: string, paths: string[]): string[] {
  if (!paths.length) return []
  const shown: string[] = []
  let size = 0
  for (const path of paths) {
    size += path.length + 2
    if (size > MAX_NAMES_CHARS) break
    shown.push(path)
  }
  const more = paths.length - shown.length
  return [`${label} (${paths.length}): ${[...shown, ...(more ? [`${more} more not shown`] : [])].join(', ')}`]
}

async function checkFolder(ports: ToolPorts, folder: string, files: FileEntry[], check: (file: string, text: string) => Report, stopped: () => boolean): Promise<ToolOutput> {
  const selected = files.filter((f) => !f.folder && /\.md$/i.test(f.path) && isInside(f.path, folder)).map((f) => f.path).sort()
  if (!selected.length) return { text: `${quote(folder)} contains no Markdown files.`, evidence: [] }
  const evidence: string[] = []
  const clean: string[] = []
  const plain: string[] = []
  const skipped: string[] = []
  const blocks: string[] = []
  const outside: { file: string; line: string }[] = []
  const scripts: string[] = []
  for (const file of selected.slice(0, MAX_FOLDER_FILES)) {
    const text = await ports.read(file)
    if (stopped()) throw cancelled()
    evidence.push(file)
    if (text.length > MAX_SOURCE_CHARS) skipped.push(file)
    else if (!text.includes('<%')) plain.push(file)
    else {
      let report: Report
      try {
        report = check(file, text)
      } catch (error) {
        if (!(error instanceof ToolError)) throw error
        skipped.push(file)
        continue
      }
      const problems = report.problems.filter((p) => p.severity !== 'info')
      const actions = outsideActions(report.actions)
      if (actions) outside.push({ file, line: `- ${file}: ${actions}` })
      const functions = userFunctionsOf(report.actions)
      if (functions.length) scripts.push(`${file} (${functions.join(', ')})`)
      if (problems.length) blocks.push([`${file}: ${totals(problems)}`, ...problems.map(problemLine)].join('\n'))
      else if (!actions) clean.push(file)
    }
  }
  const told: string[] = []
  const untold: string[] = []
  let size = 0
  for (const { file, line } of outside) {
    if (size + line.length > MAX_OUTSIDE_CHARS) untold.push(file)
    else {
      told.push(line)
      size += line.length + 1
    }
  }
  const tail = [
    ...(outside.length ? ['Do something outside the new note (tell the user about each one, also when its code has no mistakes):', ...told] : []),
    ...names('Do so too, check each one by its path', untold),
    ...names('Run user functions whose code was not read', scripts),
    ...names('No problems found by reading the code', clean),
    ...names('No Templater code', plain),
    ...names('Not checked, too long or nested too deeply', skipped),
    ...(selected.length > MAX_FOLDER_FILES ? [`${selected.length - MAX_FOLDER_FILES} more files not checked. Give a subfolder.`] : []),
    'No template was run. For what one template does and its values, call check_template with that file.',
  ].join('\n')
  const head = `${folder}: ${evidence.length} file(s) checked, ${blocks.length} with problems${outside.length ? `, ${outside.length} that do something outside the new note` : ''}.`
  const kept: string[] = []
  // Room for the sentence that names the files left out, so the closing lines are never cut.
  const total = blocks.reduce((sum, block) => sum + block.length + 1, 0)
  let used = head.length + tail.length + 10
  if (used + total > MAX_REPORT_CHARS) used += MAX_LEFT_OUT_CHARS + 60
  for (const block of blocks) {
    if (used + block.length + 1 > MAX_REPORT_CHARS) break
    kept.push(block)
    used += block.length + 1
  }
  if (kept.length < blocks.length) kept.push(`(${blocks.length - kept.length} more files with problems left out: ${blocks.slice(kept.length).map((b) => b.split(':')[0]).join(', ').slice(0, MAX_LEFT_OUT_CHARS)})`)
  return { text: [head, ...kept, tail].join('\n').slice(0, MAX_REPORT_CHARS), evidence }
}
