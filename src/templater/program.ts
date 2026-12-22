import { parse } from 'acorn'
import type { Tag } from './scan'

export const TAG_EXPRESSION_OPEN = '(await ('

export interface Node { type: string; start: number; end: number; [key: string]: unknown }
export interface ProgramResult { ast?: Node; expressions: Map<Tag, Node>; errors: { code: string; line: number; message: string; offset: number }[]; map: number[] }

export function buildProgram(text: string, tags: Tag[]): ProgramResult {
  let program = ''
  const map: number[] = []
  const errors: ProgramResult['errors'] = []
  const expressions = new Map<Tag, Node>()
  function append(s: string, offset: number, mapped = false) {
    program += s
    for (let i = 0; i < s.length; i++) map.push(offset + (mapped ? i : 0))
  }
  let pos = 0
  for (const tag of tags) {
    let literal = text.slice(pos, tag.start)
    if (tag.openTrim === '-') literal = literal.replace(/\r?\n$/, '')
    if (tag.openTrim === '_') literal = literal.replace(/\s+$/, '')
    append(`tR += ${JSON.stringify(literal)};\n`, pos)
    if (tag.kind === 'interpolation') {
      const empty = !tag.code.trim()
      let valid = true
      try {
        if (!empty) expressions.set(tag, parseTagExpression(tag.code))
      } catch (error) {
        rethrowTooDeep(error)
        valid = false
        const message = `${expressionHint(tag.code)} As it is, the whole template stops with an error.`
        errors.push({ code: 'expression_syntax', line: tag.line, offset: tag.start, message })
      }
      append('tR += (await (', tag.start)
      append(empty ? 'undefined' : valid ? tag.code : '0', tag.codeOffset, valid && !empty)
      append('));\n', tag.end)
    } else {
      append(tag.code, tag.codeOffset, true)
      append('\n', tag.end)
    }
    pos = tag.end
    if (tag.closeTrim === '-') {
      if (text.slice(pos, pos + 2) === '\r\n') pos += 2
      else if (text[pos] === '\n') pos++
    } else if (tag.closeTrim === '_') while (pos < text.length && /\s/.test(text[pos])) pos++
  }
  append(`tR += ${JSON.stringify(text.slice(pos))};`, pos)
  try {
    const ast = parse(program, { ecmaVersion: 'latest', allowAwaitOutsideFunction: true, allowReturnOutsideFunction: true }) as unknown as Node
    return { ast, expressions, errors, map }
  } catch (error) {
    rethrowTooDeep(error)
    const offset = map[(error as { pos?: number }).pos ?? 0] ?? text.length
    const reason = String((error as Error).message).replace(/\s*\(\d+:\d+\)$/, '')
    errors.push({
      code: 'program_syntax',
      line: 1 + (text.slice(0, offset).match(/\n/g) ?? []).length,
      offset,
      message: `The code has a syntax error (${reason}), so the whole template stops with an error. Check this line and that every { ( [ and quote opened in a <%* %> tag is closed.`,
    })
    return { expressions, errors, map }
  }
}

/** Code nested deeper than the stack allows is not a syntax error of the template. */
function rethrowTooDeep(error: unknown): void {
  if (error instanceof RangeError || /stack space/.test(String((error as Error).message))) throw new RangeError('Nested too deeply')
}

/** Reads the code of a <% %> tag the way the engine embeds it. */
function parseTagExpression(code: string): Node {
  const program = parse(`${TAG_EXPRESSION_OPEN}${code}))`, { ecmaVersion: 'latest', allowAwaitOutsideFunction: true }) as unknown as { body: Node[] }
  const [statement] = program.body
  if (program.body.length !== 1 || statement.type !== 'ExpressionStatement') throw new Error('Not one expression')
  const root = statement.expression as Node
  return root.type === 'AwaitExpression' ? (root.argument as Node) : root
}

function expressionHint(code: string): string {
  const body = code.trim()
  if (!body) return 'This tag is empty. Write an expression in it or remove the tag.'
  if (/^(?:const|let|var|if|for|while|return|function|\{|\})/.test(body)) return 'Statements do not work in <% %>. Use <%* ... %> for this code.'
  if (body.endsWith(';')) return 'Remove the semicolon at the end: <% %> takes one expression.'
  return 'The text between <% and %> is not valid code. Write one expression.'
}
