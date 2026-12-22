import type { Node } from './program'

export interface MomentLike {
  clone(): MomentLike
  isValid(): boolean
  add(value: unknown, unit?: string): MomentLike
  subtract(value: unknown, unit?: string): MomentLike
  startOf(unit: string): MomentLike
  endOf(unit: string): MomentLike
  weekday(day: number): MomentLike
  format(format?: string): string
}
export interface MomentFactory { (input?: string, format?: string): MomentLike; duration(value: string): unknown }
export interface ValueEnvironment { notePath: string; titleKnown: boolean; now: MomentFactory; moment: MomentFactory; answerValue?: (node: Node, vars: Map<string, Value>) => Value; invalidDate?: (value: string) => boolean }
export const unknownValue = Symbol('unknown')
/** Longer texts are not worked out: joining a text with itself again and again would fill the memory. */
const MAX_VALUE_CHARS = 2000
const short = (value: string) => (value.length > MAX_VALUE_CHARS ? unknownValue : value)
type Value = string | number | boolean | null | MomentLike | typeof unknownValue

export function memberPath(node: Node | undefined): string[] | undefined {
  if (!node) return undefined
  if (node.type === 'Identifier') return [String(node.name)]
  if (node.type === 'ChainExpression') return memberPath(node.expression as Node)
  if (node.type !== 'MemberExpression') return undefined
  const parent = memberPath(node.object as Node)
  const prop = node.property as Node
  const key = node.computed ? prop.type === 'Literal' && typeof prop.value === 'string' ? prop.value : undefined : prop.name
  return parent && typeof key === 'string' ? [...parent, key] : undefined
}

export function evaluate(node: Node | undefined, env: ValueEnvironment, vars: Map<string, Value> = new Map()): Value {
  if (!node) return unknownValue
  if (node.type === 'Literal') return typeof node.value === 'string' || typeof node.value === 'number' || typeof node.value === 'boolean' || node.value === null ? node.value : unknownValue
  if (node.type === 'Identifier') {
    const value = vars.get(String(node.name)) ?? unknownValue
    return typeof value === 'object' && value !== null ? value.clone() : value
  }
  if (node.type === 'ChainExpression') return evaluate(node.expression as Node, env, vars)
  if (node.type === 'AwaitExpression') { const value = env.answerValue?.(node.argument as Node, vars); return value === undefined || value === unknownValue ? evaluate(node.argument as Node, env, vars) : value }
  if (node.type === 'UnaryExpression' && (node.operator === '-' || node.operator === '+')) {
    const v = evaluate(node.argument as Node, env, vars)
    if (node.operator === '+' && (typeof v === 'string' || typeof v === 'number')) return Number(v)
    return typeof v === 'number' ? -v : unknownValue
  }
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    const a = evaluate(node.left as Node, env, vars), b = evaluate(node.right as Node, env, vars)
    if ((typeof a === 'string' || typeof a === 'number') && (typeof b === 'string' || typeof b === 'number')) return typeof a === 'string' || typeof b === 'string' ? short(String(a) + String(b)) : a + b
  }
  if (node.type === 'TemplateLiteral') {
    const quasis = node.quasis as Node[], expressions = node.expressions as Node[]
    let result = ''
    for (let i = 0; i < quasis.length; i++) {
      result += String((quasis[i].value as { cooked: string }).cooked)
      if (i < expressions.length) {
        const v = evaluate(expressions[i], env, vars)
        if (v === unknownValue || typeof v === 'object' && v !== null) return unknownValue
        result += String(v)
      }
    }
    return short(result)
  }
  const path = memberPath(node)
  if (path && vars.has(path[0]) && ['tp', 'moment', 'app'].includes(path[0])) return unknownValue
  const file = env.notePath.replace(/\\/g, '/')
  if (path?.join('.') === 'tp.file.title') return env.titleKnown ? (file.split('/').pop() ?? '').replace(/\.md$/i, '') : unknownValue
  if (node.type !== 'CallExpression') return unknownValue
  const callee = node.callee as Node
  const name = memberPath(callee)?.join('.')
  if (name && vars.has(name.split('.')[0]) && ['tp', 'moment', 'app'].includes(name.split('.')[0])) return unknownValue
  const args = (node.arguments as Node[]).map(arg => evaluate(arg, env, vars))
  if (args.includes(unknownValue)) return unknownValue
  if (name === 'tp.file.folder') {
    if (!env.titleKnown) return unknownValue
    const folder = file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : ''
    return args[0] === true ? folder : folder.split('/').pop() ?? ''
  }
  if (name === 'tp.file.path') return args[0] === true && env.titleKnown ? file : unknownValue
  if (name === 'moment' && (args.length === 0 || typeof args[0] === 'string') && (args.length < 2 || typeof args[1] === 'string')) { const m = (args.length ? env.moment(args[0] as string, args[1] as string | undefined) : env.now()).clone(); if (!m.isValid() && typeof args[0] === 'string' && env.invalidDate?.(args[0])) return unknownValue; return m }
  if (name?.startsWith('tp.date.') && ['now', 'tomorrow', 'yesterday', 'weekday'].includes(name.slice(8))) {
    const format = typeof args[0] === 'string' ? args[0] : 'YYYY-MM-DD'
    const reference = args[2], referenceFormat = args[3]
    const m = (typeof reference === 'string' ? env.moment(reference, typeof referenceFormat === 'string' ? referenceFormat : undefined) : env.now()).clone()
    if (!m.isValid()) return unknownValue
    const method = name.slice(8)
    if (method === 'weekday') { if (typeof args[1] !== 'number') return unknownValue; m.weekday(args[1]) }
    else {
      if (method === 'tomorrow') m.add(1, 'days')
      if (method === 'yesterday') m.subtract(1, 'days')
      if (method === 'now' && typeof args[1] === 'number') m.add(args[1], 'days')
      if (method === 'now' && typeof args[1] === 'string') m.add(env.moment.duration(args[1]))
    }
    return m.format(format)
  }
  if (callee.type === 'MemberExpression') {
    const target = evaluate(callee.object as Node, env, vars)
    if (typeof target === 'object' && target !== null) {
      const method = (callee.property as Node).name
      if (method === 'format' && (args.length === 0 || typeof args[0] === 'string')) return target.format(args[0] as string | undefined)
      if ((method === 'add' || method === 'subtract') && typeof args[0] === 'number' && typeof args[1] === 'string') return target[method](args[0], args[1])
      if ((method === 'startOf' || method === 'endOf') && typeof args[0] === 'string') return target[method](args[0])
    }
  }
  return unknownValue
}
