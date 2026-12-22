import { tokenizer } from 'acorn'
import { walk } from './ast'
import type { Setup } from './environment'
import { propertiesBlock } from './frontmatter'
import { quote } from './paths'
import { buildProgram, type Node } from './program'
import { scanTemplate, type Tag } from './scan'

const orderPattern = /^(?:-?[0-9]+(?:\.[0-9]+)?)?$/
const controlled = /^(?:IfStatement|SwitchStatement|TryStatement|ForStatement|ForInStatement|ForOfStatement|WhileStatement|DoWhileStatement|FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/

/** A statically known argument, including values that do not produce a jumpable mark. */
function rendered(node: Node | undefined): string | undefined {
  if (!node) return ''
  if (node.type === 'Identifier' && node.name === 'undefined') return ''
  if (node.type === 'Literal') {
    if (node.value === null) return ''
    if (typeof node.value === 'number' || typeof node.value === 'string') return String(node.value)
  }
  if (node.type === 'TemplateLiteral' && (node.expressions as Node[]).length === 0) {
    const element = (node.quasis as Node[])[0]
    const value = element.value as { cooked: string | null }
    return value.cooked ?? undefined
  }
  if (node.type === 'UnaryExpression' && (node.operator === '+' || node.operator === '-')) {
    const argument = node.argument as Node
    if (argument.type === 'Literal' && typeof argument.value === 'number') return String(node.operator === '-' ? -argument.value : +argument.value)
  }
  return undefined
}

function directOrder(expression: Node | undefined): string | undefined {
  let node = expression
  if (node?.type === 'AwaitExpression') node = node.argument as Node
  if (!node || node.type !== 'CallExpression' || node.optional) return undefined
  const callee = node.callee as Node
  const file = callee.object as Node | undefined
  const tp = file?.object as Node | undefined
  if (callee.type !== 'MemberExpression' || callee.computed || (callee.property as Node).name !== 'cursor' ||
      file?.type !== 'MemberExpression' || file.computed || (file.property as Node).name !== 'file' || tp?.type !== 'Identifier' || tp.name !== 'tp') return undefined
  const args = node.arguments as Node[]
  return args.length <= 1 ? rendered(args[0]) : undefined
}

/** Find member calls in code without treating strings and comments as executable code. */
function callLines(tag: Tag, name: string): number[] {
  const tokens: { label: string; value: unknown; start: number }[] = []
  try {
    const stream = tokenizer(tag.code, { ecmaVersion: 'latest', allowAwaitOutsideFunction: true })
    while (true) {
      const token = stream.getToken()
      if (token.type.label === 'eof') break
      tokens.push({ label: token.type.label, value: tag.code.slice(token.start, token.end), start: token.start })
    }
  } catch { /* Keep the tokens read before a syntax error. */ }
  const lines: number[] = []
  for (let i = 0; i + 5 < tokens.length; i++) {
    const part = tokens.slice(i, i + 6)
    if (part[0].label === 'name' && part[0].value === 'tp' && part[1].label === '.' && part[2].value === 'file' && part[3].label === '.' && part[4].value === name && part[5].label === '(') {
      lines.push(tag.line + (tag.code.slice(0, part[0].start).match(/\n/g) ?? []).length)
    }
  }
  return lines
}

/** Describe literal cursor marks in the order in which Templater removes them. */
export function cursorStops(text: string, jump: Setup['jump'], jumpAfterName?: Setup['jumpAfterName'], errors = false): string[] {
  const { tags } = scanTemplate(text)
  const built = buildProgram(text, tags)
  const conditional = new Set<number>()
  if (built.ast) walk(built.ast, (node, parents) => {
    if (node.type === 'ExpressionStatement' && parents.some((parent) => controlled.test(parent.type))) conditional.add(built.map[node.start])
  })
  const made: number[] = []
  const marks = tags.flatMap((tag) => {
    const order = tag.kind === 'interpolation' && !tag.dynamic ? directOrder(built.expressions.get(tag)) : undefined
    if (order === undefined) {
      made.push(...callLines(tag, 'cursor'))
      return []
    }
    if (!orderPattern.test(order)) return []
    return [{ tag, order, number: Number(order), conditional: conditional.has(tag.start) }]
  })
  const include = tags.some((tag) => callLines(tag, 'include').length > 0)
  // The notes about includes and errors only qualify cursor stops; a template without cursor marks gets none of them.
  if (!marks.length && !made.length) return []

  const block = propertiesBlock(text)
  const blockEnd = block ? block.index + text.slice(block.index).indexOf('\n') + 1 + block.body.length : -1
  const headings: (string | undefined)[] = []
  const headingLines = new Set<number>()
  let heading: string | undefined
  let fence: { character: string; length: number } | undefined
  let offset = 0
  text.split(/\n/).forEach((raw, index) => {
    const line = raw.replace(/\r$/, '')
    if (!block || offset < block.index || offset > blockEnd) {
      const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
      const marker = match?.[1]
      if (fence) {
        if (marker && marker[0] === fence.character && marker.length >= fence.length && /^\s*$/.test(match[2])) fence = undefined
      } else if (marker && (marker[0] !== '`' || !match[2].includes('`'))) fence = { character: marker[0], length: marker.length }
      else if (/^ {0,3}#{1,6}\s+\S/.test(line)) { heading = line.trim(); headingLines.add(index + 1) }
    }
    headings.push(heading)
    offset += raw.length + 1
  })

  const remaining = [...marks].sort((a, b) => a.number - b.number)
  const result: string[] = []
  let stop = 0
  while (remaining.length) {
    stop++
    const first = remaining[0]
    const group = first.order === '' ? [remaining.shift()!] : remaining.filter((mark) => mark.order !== '' && String(mark.number) === String(first.number))
    if (first.order !== '') {
      const selected = new Set(group)
      for (let i = remaining.length - 1; i >= 0; i--) if (selected.has(remaining[i])) remaining.splice(i, 1)
    }
    for (const mark of group) {
      const start = text.lastIndexOf('\n', mark.tag.start - 1) + 1
      const previous = tags.filter((tag: Tag) => tag.end <= mark.tag.start && tag.end > start).at(-1)
      const before = text.slice(previous?.end ?? start, mark.tag.start).trim()
      const short = before.length > 40 ? `…${before.slice(-40)}` : before
      const above = headings[mark.tag.line - 1]
      const location = headingLines.has(mark.tag.line) ? 'on the heading line' : above ? `under ${quote(above, 40)}` : 'before any heading'
      const code = `tp.file.cursor(${mark.order})`
      const written = mark.tag.code.trim().replace(/^await\s+/, '')
      result.push(`${stop}. line ${mark.tag.line} ${code}${written === code ? '' : ` (written ${written})`}: ${location}${short ? `, after ${quote(short, 50)}` : ''}${mark.conditional ? ', only when that code runs' : ''}`)
    }
  }
  const setting = jump === true
    ? `"Automatic jump to cursor" is on: after the template runs, the cursor goes to stop 1.${jumpAfterName === false ? ' With "Create new note from template" the file name is selected first, because "Jump to note content after creating note" is off.' : ''}`
    : jump === false
      ? '"Automatic jump to cursor" is off: the marks stay in the new note as text until the user runs "Templater: Jump to next cursor location", which goes to stop 1 first.'
      : 'Whether the cursor goes to stop 1 by itself depends on "Automatic jump to cursor", which could not be read.'
  const uniqueLines = [...new Set(made)]
  return [
    ...(marks.length ? ['Cursor stops, in the order Templater goes to them (lowest number first; marks with the same number get a cursor each at the same time):', ...result.slice(0, 12), ...(result.length > 12 ? [`- and ${result.length - 12} more`] : []), setting] : []),
    ...(uniqueLines.length ? [`Cursor marks made by code are not listed (${uniqueLines.slice(0, 6).map((line) => `line ${line}`).join(', ')}), so the real order can differ.`] : []),
    ...(include ? ['Included templates can add cursor marks that are not listed.'] : []),
    ...(errors ? ['Until the errors above are fixed, the template stops with an error and places no cursor.'] : []),
  ]
}
