import { Aliases } from './aliases'
import { api } from './api'
import { collectBindings, isReference, walk } from './ast'
import { inspectCall } from './calls'
import { checkFrontmatter, ownProperties } from './frontmatter'
import { quote } from './paths'
import { buildProgram, type Node } from './program'
import { scanTemplate } from './scan'
import { evaluate, memberPath, unknownValue, type ValueEnvironment } from './values'

export interface Environment extends ValueEnvironment {
  userFunctions?: string[]
  scriptsFolder?: string
  resolveLink?: (link: string) => boolean
  /** Whether a bare name exists where templates run. Without it undeclared names are not reported. */
  isGlobal?: (name: string) => boolean
}
export interface Problem { code: string; severity: 'error' | 'warning' | 'info'; line: number; snippet: string; message: string }
export interface Action { type: string; line: number; [key: string]: unknown }
export interface Report { problems: Problem[]; actions: Action[]; values: { line: number; code: string; value: string | number | boolean | null }[] }
export type ProblemFn = (code: string, severity: Problem['severity'], line: number, message: string) => void

const TEXT_OPERATORS = ['+', '==', '===', '!=', '!==', '<', '>', '<=', '>=']
const FREE_MODULES = ['frontmatter', 'obsidian', 'app', 'user']
const ENGINE_NAMES = ['tp', 'app', 'moment', 'tR', 'arguments']
/** Modules of tp that are often written without tp. */
const BARE_MODULES = ['date', 'file', 'system', 'frontmatter']
const PROMISE_MEMBERS = ['then', 'catch', 'finally']

export function checkTemplate(text: string, env: Environment): Report {
  const report: Report = { problems: [], actions: [], values: [] }
  const scan = scanTemplate(text)
  const lines = text.split(/\r?\n/)
  const seen = new Set<string>()
  const problem: ProblemFn = (code, severity, line, message) => {
    const key = `${line} ${code} ${message}`
    if (seen.has(key)) return
    seen.add(key)
    report.problems.push({ code, severity, line, snippet: (lines[line - 1] ?? '').trim().slice(0, 80), message })
  }
  if (scan.unclosed) problem('unclosed_tag', 'error', scan.unclosed.line, 'This <% has no closing %>, so the whole template stops with an error. Add %> at the end of this tag.')
  const built = buildProgram(text, scan.tags)
  for (const error of built.errors) problem(error.code, 'error', error.line, error.message)
  for (const tag of scan.tags) if (tag.kind === 'interpolation' && !tag.code.trim()) problem('empty_tag', 'warning', tag.line, 'This tag is empty: Templater writes the word "undefined" here. Write an expression in it or remove the tag.')
  if (scan.tags.length) {
    lines.forEach((line, i) => {
      if (/\{\{(?:title|date|time)\}\}/.test(line)) problem('core_placeholder', 'info', i + 1, 'Templater leaves {{title}}, {{date}} and {{time}} as they are. Write <% tp.file.title %> or <% tp.date.now("YYYY-MM-DD") %>.')
    })
  }
  checkFrontmatter(text, scan.tags, problem)
  const ast = built.ast
  if (!ast) return finish(report)

  const { declared, fixed, resolves, early } = collectBindings(ast)
  const vars = new Map<string, ReturnType<typeof evaluate>>()
  const promises = new Set<string>()
  const aliases = new Aliases()
  for (const name of ['tp', 'moment', 'app']) if (declared.has(name)) vars.set(name, unknownValue)
  const { lineAt, inTag, source } = locator(text, scan.tags, built.map)
  const own = env.titleKnown ? new Set<string>() : ownProperties(text)

  walk(ast, (node, parents) => {
    if (!inTag(node)) return
    const parent = parents.at(-1)
    const line = lineAt(node)
    const isLocal = (name: string) => declared.has(name) && resolves(name, parents)
    if (node.type === 'VariableDeclarator') aliases.add(node.id as Node, node.init as Node | undefined, fixed, isLocal)
    if (node.type === 'VariableDeclarator' && (node.id as Node).type === 'Identifier') {
      const name = String((node.id as Node).name)
      const init = node.init as Node | undefined
      const value = evaluate(init, env, vars)
      if (value !== unknownValue && fixed(name)) vars.set(name, value)
      if (init && isAsyncCall(init) && fixed(name) && !declared.has('tp')) promises.add(name)
    }
    if (node.type === 'MemberExpression' && !declared.has('tp')) inspectMember(node, parents, line, env, own, problem)
    if (['CallExpression', 'NewExpression', 'ImportExpression'].includes(node.type)) {
      inspectCall(node, parent, { env, vars, pathOf: (n) => aliases.path(n, isLocal), line, problem, source, action: (type, details = {}) => void report.actions.push({ type, line, ...details }) })
    }
    if (node.type === 'Identifier' && isReference(node, parent)) {
      const name = String(node.name)
      if (promises.has(name)) {
        const fix = `Put await where ${name} is set: const ${name} = await ...`
        const member = usedMember(node, parent)
        if (member) problem('missing_await', 'error', line, `${name} is still waiting for its value when .${member} is used, so the whole template stops with an error. ${fix}`)
        else if (isTextUse(parents)) problem('missing_await', 'warning', line, `${name} is still waiting for its value here, so [object Promise] is written. ${fix}`)
        else if (isTest(node, parents)) problem('missing_await', 'warning', line, `${name} is still waiting for its value here, so this test always counts as true. ${fix}`)
      }
      const above = early(node, parents)
      if (above) {
        const effect = above === 'error' ? 'so the whole template stops with an error' : 'so "undefined" is written'
        problem('used_before_set', above === 'error' ? 'error' : 'warning', line, `${name} is used above the code that sets it, ${effect}. Move the <%* %> block that sets ${name} above this line. If that is above the properties, end the block with -%>.`)
      }
      const bare = BARE_MODULES.includes(name) && parent?.type === 'MemberExpression' && !resolves(name, parents)
      const known = ENGINE_NAMES.includes(name) || !env.isGlobal || env.isGlobal(name) || resolves(name, parents) || isCaught(parents)
      if (bare) problem('unknown_global', 'error', line, `${name} is not defined, so the whole template stops with an error. ${suggestModule(name, memberPath(parent)?.[1])}`)
      else if (!known) {
        const hint = declared.has(name) ? `It is set inside { } or a function and does not exist here. Set it before that block: <%* let ${name}; ... -%>` : suggestName(name)
        problem('unknown_name', 'error', line, `${name} is not defined, so the whole template stops with an error. ${hint}`)
      }
    }
    if (isAsyncCall(node) && !declared.has('tp')) inspectPromise(node, parents, line, source, problem)
  })

  const failing = new Set(report.problems.filter((p) => ['unknown_name', 'unknown_global', 'used_before_set'].includes(p.code)).map((p) => p.line))
  for (const tag of scan.tags) {
    const expr = built.expressions.get(tag)
    if (tag.dynamic && tag.kind === 'interpolation' && env.titleKnown) {
      problem('dynamic_command', 'info', tag.line, 'In a note, <%+ %> is calculated each time the note is shown in reading view. Templater no longer maintains this feature.')
    } else if (tag.dynamic && tag.kind === 'interpolation') {
      const value = expr?.type === 'UnaryExpression' ? evaluate(expr.argument as Node, env, vars) : unknownValue
      const numeric = typeof value === 'number' || (typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value)))
      problem('dynamic_command', numeric ? 'info' : 'warning', tag.line, 'In a template <%+ %> does not stay as live code: it is calculated once, as a number, so a date or text becomes NaN. Remove the +.')
    }
    if (!expr || expr.type === 'Literal' || failing.has(tag.line)) continue
    const value = evaluate(expr, env, vars)
    if (value !== unknownValue && (value === null || typeof value !== 'object')) report.values.push({ line: tag.line, code: tag.code.trim(), value })
  }
  return finish(report)
}

function finish(report: Report): Report {
  report.actions.sort((a, b) => a.line - b.line)
  report.problems.sort((a, b) => a.line - b.line)
  return report
}

function locator(text: string, tags: ReturnType<typeof scanTemplate>['tags'], map: number[]) {
  const starts = [0]
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1)
  const last = <T>(items: T[], fits: (item: T) => boolean): number => {
    let low = 0
    let high = items.length
    while (low < high) {
      const mid = (low + high) >>> 1
      if (fits(items[mid])) low = mid + 1
      else high = mid
    }
    return low - 1
  }
  const offset = (node: Node) => map[node.start] ?? 0
  return {
    lineAt: (node: Node) => last(starts, (start) => start <= offset(node)) + 1,
    inTag: (node: Node) => {
      const tag = tags[last(tags, (t) => t.codeOffset <= offset(node))]
      return !!tag && offset(node) <= tag.codeOffset + tag.code.length
    },
    source: (node: Node | undefined) => (node ? text.slice(offset(node), (map[node.end - 1] ?? 0) + 1) : undefined),
  }
}

function inspectMember(node: Node, parents: Node[], line: number, env: Environment, own: Set<string>, problem: ProblemFn): void {
  const path = memberPath(node)
  if (!path || path[0] !== 'tp' || path.length < 2 || path.length > 3) return
  const [, mod, member] = path
  const parent = parents.at(-1)
  /** More is read from this value: tp.file inside tp.file.title, or tp.file.name inside tp.file.name.trim(). */
  const inner = parent?.type === 'MemberExpression' && parent.object === node
  if (inner && path.length === 2) return
  const called = parent?.type === 'CallExpression' && parent.callee === node
  const module = Object.hasOwn(api, mod) ? api[mod] : undefined
  /** Reading on from a missing value, and any member of a missing module, stops the template like a call does. */
  const stops = called || inner || (!module && member !== undefined)
  const handled = stops
    ? ((called || inner) && parent?.optional === true) || (!module && node.optional === true)
    : parents.some((p) => p.type === 'ChainExpression' || p.type === 'LogicalExpression' || (p.type === 'UnaryExpression' && p.operator === 'typeof') || ((p.type === 'IfStatement' || p.type === 'ConditionalExpression') && p.test === node))
  if (handled || isTestedFirst(node, path, parents)) return
  if (mod === 'frontmatter' && member && own.has(member)) {
    problem('own_property', 'warning', line, `tp.frontmatter reads the note as it was before this template, so in a new note tp.frontmatter.${member} is undefined. Keep the value in a variable first (<%* const value = await tp.system.prompt("...") -%>) and write <% value %> in both places.`)
  }
  const exists = module && (member === undefined || FREE_MODULES.includes(mod) || Object.hasOwn(module, member))
  const name = path.join('.')
  if (!exists) {
    const choices = module ? Object.keys(module).map((key) => `tp.${mod}.${key}`) : Object.keys(api).map((key) => `tp.${key}`)
    problem(stops ? 'unknown_member' : 'undefined_member', stops ? 'error' : 'warning', line, `${name} does not exist${stops ? ', so the whole template stops with an error' : ', so "undefined" is written'}. Existing: ${choices.join(', ')}.`)
  } else if (called && member && module[member] === 'property') problem('not_a_function', 'error', line, `${name} is a value, not a function, so the whole template stops with an error. Remove the parentheses: ${name}`)
  if (called && mod === 'user' && member && env.userFunctions && !env.userFunctions.includes(member)) {
    problem('unknown_user_function', 'error', line, `There is no user function ${member} yet. Until ${env.scriptsFolder ? `${member}.js is saved in the script folder ${quote(env.scriptsFolder)}` : `${member}.js is saved in a script folder set in the Templater settings`}, the whole template stops with an error. ${env.userFunctions.length ? `Existing: ${env.userFunctions.map((f) => `tp.user.${f}`).join(', ')}.` : 'This vault has no user functions.'}`)
  }
}

/** `if (tp.user.x) tp.user.x()` and `tp.x && tp.x.y`: the code looks whether it exists before it uses it. */
function isTestedFirst(node: Node, path: string[], parents: Node[]): boolean {
  const name = `${path.join('.')}.`
  const mentions = (test: Node) => {
    let found = false
    walk(test, (inner) => {
      const tested = memberPath(inner)
      if (tested && tested.length > 1 && name.startsWith(`${tested.join('.')}.`)) found = true
    })
    return found
  }
  return parents.some((p, i) => {
    const child = parents[i + 1] ?? node
    if (p.type === 'LogicalExpression') return child === p.right && mentions(p.left as Node)
    return (p.type === 'IfStatement' || p.type === 'ConditionalExpression') && child !== p.test && mentions(p.test as Node)
  })
}

function isAsyncCall(node: Node): boolean {
  if (node.type !== 'CallExpression') return false
  const path = memberPath(node.callee as Node)
  return path?.length === 3 && path[0] === 'tp' && api[path[1]]?.[path[2]] === 'async'
}

function inspectPromise(node: Node, parents: Node[], line: number, source: (node: Node) => string | undefined, problem: ProblemFn): void {
  const parent = parents.at(-1)
  const call = (source(node) ?? '').slice(0, 80)
  if (parent?.type === 'MemberExpression' && parent.object === node) {
    const member = usedMember(node, parent)
    if (member) problem('missing_await', 'error', line, `The answer is not there yet when .${member} is used, so the whole template stops with an error. Write (await ${call}).${member}`)
  } else if (isTextUse(parents)) problem('missing_await', 'warning', line, `Without await this writes [object Promise]. Write await ${call}`)
  else if (isTest(node, parents)) problem('missing_await', 'warning', line, `Without await this test always counts as true. Write await ${call}`)
}

/** The member read from a value that is still a Promise, except the ones a Promise has. */
function usedMember(node: Node, parent: Node | undefined): string | undefined {
  if (parent?.type !== 'MemberExpression' || parent.object !== node) return undefined
  const property = parent.property as Node
  const member = parent.computed ? property.value : property.name
  return typeof member === 'string' && !PROMISE_MEMBERS.includes(member) ? member : undefined
}

/** `if (x)`, `!x` and `a && x` inside a test. */
function isTest(node: Node, parents: Node[]): boolean {
  let child = node
  for (let i = parents.length - 1; i >= 0; i--) {
    const p = parents[i]
    if (p.type === 'IfStatement' || p.type === 'ConditionalExpression') return p.test === child
    if (p.type !== 'LogicalExpression' && !(p.type === 'UnaryExpression' && p.operator === '!')) return false
    child = p
  }
  return false
}

function isTextUse(parents: Node[]): boolean {
  for (let i = parents.length - 1; i >= 0; i--) {
    const p = parents[i]
    if (p.type === 'AwaitExpression' || p.type === 'ReturnStatement') return false
    if (p.type === 'CallExpression') {
      const path = memberPath(p.callee as Node)?.join('.')
      if (path === 'Promise.all' || path?.endsWith('.then')) return false
      if (['tp.file.rename', 'tp.file.move', 'tp.file.create_new'].includes(path ?? '')) return true
    }
    if (p.type === 'TemplateLiteral' || (p.type === 'BinaryExpression' && TEXT_OPERATORS.includes(String(p.operator))) || (p.type === 'AssignmentExpression' && p.operator === '+=')) return true
    if (p.type === 'VariableDeclarator' || p.type.endsWith('Statement')) break
  }
  return false
}

/** Inside try { } with a catch an error does not stop the template. */
function isCaught(parents: Node[]): boolean {
  return parents.some((p, i) => p.type === 'TryStatement' && !!p.handler && parents[i + 1] === p.block)
}

function suggestModule(mod: string, member: string | undefined): string {
  if (mod === 'frontmatter' || (member && Object.hasOwn(api[mod], member))) return `Write tp.${mod}.${member ?? '...'}.`
  return `Write one of ${Object.keys(api[mod]).map((key) => `tp.${mod}.${key}`).join(', ')}.`
}

function suggestName(name: string): string {
  const matches = Object.entries(api).flatMap(([mod, members]) => (Object.hasOwn(members, name) ? [`tp.${mod}.${name}`] : []))
  return matches.length ? `Write ${matches.join(' or ')}, or set it first: <%* const ${name} = ... -%>` : `Set it first in a tag above: <%* const ${name} = ... -%>`
}
