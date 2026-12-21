import type { Node } from './program'

const isNode = (value: unknown): value is Node => !!value && typeof value === 'object' && 'type' in value && typeof value.type === 'string'

export function walk(node: Node, visit: (node: Node, parents: Node[]) => void, parents: Node[] = []): void {
  visit(node, parents)
  const next = [...parents, node]
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const child of value as unknown[]) if (isNode(child)) walk(child, visit, next)
    } else if (isNode(value)) walk(value, visit, next)
  }
}

/** True when an Identifier node is read as a variable, not used as a property name, key, label or declaration. */
export function isReference(node: Node, parent: Node | undefined): boolean {
  if (!parent) return true
  if (parent.type === 'MemberExpression') return parent.object === node || parent.computed === true
  if (['Property', 'MethodDefinition', 'PropertyDefinition'].includes(parent.type) && parent.key === node) return parent.computed === true || parent.shorthand === true
  if (parent.type === 'VariableDeclarator' && parent.id === node) return false
  return !['LabeledStatement', 'BreakStatement', 'ContinueStatement', 'MetaProperty'].includes(parent.type)
}

export type Bindings = { declared: Set<string>; counts: Map<string, number>; changed: Set<string> }

const MUTATORS = ['add', 'subtract', 'startOf', 'endOf', 'set', 'weekday']
const FUNCTIONS = ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']

/** Names the template declares, how often, and names whose value may change after the declaration. */
export function collectBindings(ast: Node): Bindings {
  const declared = new Set<string>()
  const counts = new Map<string, number>()
  const changed = new Set<string>()
  const bind = (node: unknown, target: Set<string>) => {
    if (isNode(node)) walk(node, (child) => void (child.type === 'Identifier' && target.add(String(child.name))))
  }
  walk(ast, (node) => {
    if (node.type === 'VariableDeclarator') {
      const names = new Set<string>()
      bind(node.id, names)
      for (const name of names) {
        declared.add(name)
        counts.set(name, (counts.get(name) ?? 0) + 1)
      }
    }
    if (FUNCTIONS.includes(node.type)) for (const param of node.params as Node[]) bind(param, declared)
    if (FUNCTIONS.includes(node.type) || node.type === 'ClassDeclaration' || node.type === 'ClassExpression') bind(node.id, declared)
    if (node.type === 'CatchClause') bind(node.param, declared)
    if (node.type === 'AssignmentExpression') bind(node.left, changed)
    if (node.type === 'UpdateExpression') bind(node.argument, changed)
    if (node.type === 'CallExpression') {
      const callee = node.callee as Node
      const object = callee.object as Node | undefined
      if (callee.type === 'MemberExpression' && object?.type === 'Identifier' && MUTATORS.includes(String((callee.property as Node).name))) changed.add(String(object.name))
    }
  })
  return { declared, counts, changed }
}
