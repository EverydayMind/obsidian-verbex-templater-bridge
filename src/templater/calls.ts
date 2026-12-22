import type { Environment, ProblemFn } from './check'
import { nameParts } from './name-parts'
import type { Node } from './program'
import { evaluate, memberPath, unknownValue } from './values'

export type CallContext = {
  env: Environment
  vars: Map<string, ReturnType<typeof evaluate>>
  /** The path a node stands for, also through a name such as const { vault } = app. */
  pathOf: (node: Node | undefined) => string[] | undefined
  line: number
  problem: ProblemFn
  action: (type: string, details?: Record<string, unknown>) => void
  /** The template text of a node. */
  source: (node: Node | undefined) => string | undefined
}

const ASKS = ['tp.system.prompt', 'tp.system.suggester', 'tp.system.multi_suggester']
const NAMES: Record<string, string> = { 'tp.file.rename': 'renames', 'tp.file.move': 'moves_to', 'tp.file.create_new': 'creates_note' }
const NETWORK = ['requestUrl', 'tp.obsidian.requestUrl', 'fetch', 'XMLHttpRequest', 'WebSocket', 'navigator.sendBeacon']
const CHANGES = ['create', 'createFolder', 'createBinary', 'modify', 'modifyBinary', 'append', 'process', 'delete', 'trash', 'trashFile', 'rename', 'renameFile', 'copy', 'write', 'writeBinary', 'remove', 'rmdir', 'processFrontMatter']
const READS = ['getMarkdownFiles', 'getFiles', 'read', 'cachedRead']

export function inspectCall(node: Node, parent: Node | undefined, context: CallContext): void {
  const { env, vars, pathOf, line, problem, action, source } = context
  const callee = node.callee as Node | undefined
  const path = pathOf(callee)?.join('.') ?? ''
  const args = (node.arguments as Node[] | undefined) ?? []
  const value = (index: number) => {
    const v = evaluate(args[index], env, vars)
    return v === unknownValue || (typeof v === 'object' && v !== null) ? undefined : v
  }
  const known = (index: number) => (value(index) === undefined ? { code: source(args[index]) } : { value: value(index) })

  if (ASKS.includes(path)) {
    const list = args[0]?.type === 'ArrayExpression' ? (args[0].elements as Node[]).map((element) => evaluate(element, env, vars)) : undefined
    const options = list && !list.includes(unknownValue) ? list : undefined
    action('asks', path === 'tp.system.prompt' ? { name: 'prompt', ...known(0), default: value(1) } : { name: 'suggester', options })
  }
  if (NAMES[path]) checkName(path, args, parent, context, known)
  if (path === 'tp.file.include') {
    action('includes', known(0))
    const link = args[0]?.type === 'Literal' ? args[0].value : undefined
    if (typeof link === 'string') {
      if (!/^\[\[[\s\S]+\]\]$/.test(link)) problem('include_not_link', 'error', line, `include needs a link in double brackets. Write "[[${link.replace(/\.md$/i, '')}]]".`)
      else if (env.resolveLink && !env.resolveLink(link)) problem('include_missing', 'warning', line, `${link} does not exist in the vault, so the template stops with an error. Use an existing note.`)
    }
  }
  if (path === 'tp.system.clipboard') action('reads_clipboard')
  if (path.startsWith('tp.user.')) action('user_script', { name: path.slice(8) })
  if (path.startsWith('tp.web.')) action('network', { url: path === 'tp.web.request' ? value(0) : path, code: source(args[0]) })
  else if (NETWORK.includes(path)) action('network', { url: value(0), code: source(args[0]) })
  if (path === 'app.commands.executeCommandById') action('runs_command', { command: value(0), code: source(args[0]) })
  if (/^app\.(?:vault|fileManager)\./.test(path)) {
    const method = path.split('.').at(-1) ?? ''
    if (CHANGES.includes(method)) action(isThisNote(args[0], context) ? 'changes_note' : 'changes_vault', { method })
    if (READS.includes(method)) action('reads_vault', { method })
  }
  const hiddenName = callee?.type === 'MemberExpression' && callee.computed && !memberPath(callee) && ['app', 'window', 'globalThis'].includes(pathOf(callee.object as Node)?.[0] ?? '')
  if (['eval', 'Function', 'require'].includes(path) || node.type === 'ImportExpression' || (path === 'setTimeout' && typeof value(0) === 'string') || hiddenName) action('unreadable_code')

  if (['tp.system.suggester', 'tp.system.multi_suggester'].includes(path) && args.length === 1 && args[0].type !== 'SpreadElement') {
    problem('suggester_values', 'error', line, `${path} needs two lists: the texts to show and the values to give back. With one list the window has nothing to choose. Write the list twice if they are the same.`)
  }
  if (path === 'tp.date.weekday' && args.length < 2 && args[0]?.type !== 'SpreadElement') {
    problem('weekday_number', 'error', line, 'tp.date.weekday needs the day as its 2nd value, so the whole template stops with an error. Write tp.date.weekday("YYYY-MM-DD", 0) for the first day of this week.')
  }
  const reference = value(2)
  const format = value(3)
  const formatKnown = args.length < 4 || typeof format === 'string'
  if (['tp.date.now', 'tp.date.weekday'].includes(path) && typeof reference === 'string' && formatKnown) {
    if (!env.moment(reference, typeof format === 'string' ? format : undefined).isValid()) {
      problem('bad_reference_date', 'error', line, `"${reference}" is not a date in the format "${typeof format === 'string' ? format : 'YYYY-MM-DD'}", so Templater stops with an error. Give a date text and its format as the 3rd and 4th values.`)
    }
  }
}

/** The file the template is run for, not another one. */
function isThisNote(node: Node | undefined, { pathOf }: CallContext): boolean {
  const path = (n: Node | undefined) => pathOf(n)?.join('.')
  if (path(node) === 'tp.config.target_file') return true
  if (node?.type !== 'CallExpression' || path(node.callee as Node) !== 'tp.file.find_tfile') return false
  const [name] = node.arguments as Node[]
  return ['tp.file.title', 'tp.file.path'].includes(path(name?.type === 'CallExpression' ? (name.callee as Node) : name) ?? '')
}

function checkName(path: string, args: Node[], parent: Node | undefined, context: CallContext, known: (index: number) => Record<string, unknown>): void {
  const { env, vars, line, problem, action } = context
  const index = path === 'tp.file.create_new' ? 1 : 0
  const other = path === 'tp.file.move' && args.length > 1 && !isThisNote(args[1], context)
  action(other ? 'moves_other' : NAMES[path], known(index))
  if (parent?.type === 'ExpressionStatement') problem('not_awaited_change', 'warning', line, `${path} is not waited for, so the lines after it can run too early. Write await ${path}(...).`)
  const invalid = path === 'tp.file.rename' ? /[\\/:*?"<>|]/g : /[\\:*?"<>|]/g
  const parts = nameParts(args[index], env, vars)
  const found = [...new Set(parts.flatMap((part) => part.match(invalid) ?? []))]
  if (found.length) {
    const time = found.includes(':') ? ' For a time use the format HHmm instead of HH:mm.' : ''
    const folder = found.includes('/') ? ' To move the note to a folder use tp.file.move.' : ''
    problem('bad_file_name', 'error', line, `A file name cannot contain ${found.join(' ')}, so this name is refused.${time}${folder}`, found, parts.join(''))
  }
  const name = evaluate(args[index], env, vars)
  const last = typeof name === 'string' ? name : nameParts(args[index], env, vars).at(-1)
  if (path !== 'tp.file.create_new' && last && /\.md$/i.test(last)) problem('move_with_extension', 'warning', line, 'Templater adds .md itself, so the file would end in .md.md. Remove .md from the name.')
}
