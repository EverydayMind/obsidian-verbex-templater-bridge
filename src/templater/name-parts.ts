import type { Node } from './program'
import { evaluate, memberPath, type ValueEnvironment } from './values'

type Variables = Map<string, ReturnType<typeof evaluate>>

export function nameParts(node: Node | undefined, env: ValueEnvironment, vars: Variables): string[] {
  if (!node) return []
  const value = evaluate(node, env, vars)
  if (typeof value === 'string') return [value]
  if (node.type === 'TemplateLiteral') {
    return [
      ...(node.quasis as Node[]).map(q => String((q.value as { cooked: string }).cooked)),
      ...(node.expressions as Node[]).flatMap(n => nameParts(n, env, vars)),
    ]
  }
  if (node.type === 'BinaryExpression' && node.operator === '+' ||
      node.type === 'LogicalExpression' && ['||', '??'].includes(String(node.operator))) {
    return [...nameParts(node.left as Node, env, vars), ...nameParts(node.right as Node, env, vars)]
  }
  if (node.type === 'ConditionalExpression') {
    return [...nameParts(node.consequent as Node, env, vars), ...nameParts(node.alternate as Node, env, vars)]
  }
  if (node.type === 'AwaitExpression') return nameParts(node.argument as Node, env, vars)
  if (node.type === 'CallExpression') {
    const path = memberPath(node.callee as Node)?.join('.') ?? ''
    if (path.endsWith('.format') ||
        /^tp\.(date\.(now|tomorrow|yesterday|weekday)|file\.(creation_date|last_modified_date))$/.test(path)) {
      const arg = (node.arguments as Node[])[0]
      if (!arg && /^tp\.file\.(creation_date|last_modified_date)$/.test(path)) return ['YYYY-MM-DD HH:mm']
      if (arg?.type === 'Literal' && typeof arg.value === 'string') return [arg.value]
    }
  }
  return []
}
