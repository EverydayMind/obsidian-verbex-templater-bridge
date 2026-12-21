import type { Node } from './program'

const isNode = (value: unknown): value is Node => !!value && typeof value === 'object' && 'type' in value && typeof value.type === 'string'

/** Visits every node. `parents` is one array reused for the whole walk: read it during the visit, do not keep it. */
export function walk(node: Node, visit: (node: Node, parents: Node[]) => void, parents: Node[] = []): void {
  visit(node, parents)
  parents.push(node)
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const child of value as unknown[]) if (isNode(child)) walk(child, visit, parents)
    } else if (isNode(value)) walk(value, visit, parents)
  }
  parents.pop()
}

/** True when an Identifier node is read as a variable, not used as a property name, key, label or declaration. */
export function isReference(node: Node, parent: Node | undefined): boolean {
  if (!parent) return true
  if (parent.type === 'MemberExpression') return parent.object === node || parent.computed === true
  if (['Property', 'MethodDefinition', 'PropertyDefinition'].includes(parent.type) && parent.key === node) return parent.computed === true || parent.shorthand === true
  if (parent.type === 'VariableDeclarator' && parent.id === node) return false
  return !['LabeledStatement', 'BreakStatement', 'ContinueStatement', 'MetaProperty'].includes(parent.type)
}

export type Bindings = {
  /** Every declared name, wherever it is declared. */
  declared: Set<string>
  /** Names with one declaration and no later change: their first value is their only value. */
  fixed: (name: string) => boolean
  /** Whether a use at this place finds the name, following the block and function rules of the language. */
  resolves: (name: string, parents: Node[]) => boolean
  /** Whether a use stands above the code that sets the name: an error, or for `var` the text undefined. */
  early: (node: Node, parents: Node[]) => 'error' | 'undefined' | undefined
}

type Binding = { kind: string; node: Node; owner: Node | undefined }

const MUTATORS = ['add', 'subtract', 'startOf', 'endOf', 'set', 'weekday']
const FUNCTIONS = ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']
const LOOPS = ['ForStatement', 'ForInStatement', 'ForOfStatement', 'WhileStatement', 'DoWhileStatement']
const BLOCKS = ['Program', 'BlockStatement', 'StaticBlock', 'SwitchStatement', 'ForStatement', 'ForInStatement', 'ForOfStatement', ...FUNCTIONS]

/** The names a declaration or an assignment target introduces, without default values and property keys. */
function patternNames(node: unknown): string[] {
  if (!isNode(node)) return []
  if (node.type === 'Identifier') return [String(node.name)]
  if (node.type === 'ObjectPattern') return (node.properties as Node[]).flatMap((p) => patternNames(p.type === 'RestElement' ? p.argument : p.value))
  if (node.type === 'ArrayPattern') return (node.elements as unknown[]).flatMap(patternNames)
  if (node.type === 'AssignmentPattern') return patternNames(node.left)
  if (node.type === 'RestElement') return patternNames(node.argument)
  return []
}

function nearest(parents: Node[], types: string[]): Node | undefined {
  for (let i = parents.length - 1; i >= 0; i--) if (types.includes(parents[i].type)) return parents[i]
  return undefined
}

export function collectBindings(ast: Node): Bindings {
  const scopes = new Map<Node, Map<string, Binding>>()
  const counts = new Map<string, number>()
  const changed = new Set<string>()
  /** Set without a declaration, or tested with typeof: such a name is not reported. */
  const free = new Set<string>()
  const declare = (scope: Node | undefined, names: string[], binding: Binding) => {
    const target = scope ?? ast
    const known = scopes.get(target) ?? new Map<string, Binding>()
    scopes.set(target, known)
    for (const name of names) {
      if (!known.has(name)) known.set(name, binding)
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
  }
  walk(ast, (node, parents) => {
    const block = () => nearest(parents, BLOCKS)
    const outer = () => nearest(parents, FUNCTIONS)
    const as = (kind: string): Binding => ({ kind, node, owner: outer() })
    if (node.type === 'VariableDeclarator') {
      const kind = String(parents.at(-1)?.kind)
      declare(kind === 'var' ? outer() : block(), patternNames(node.id), as(kind))
    }
    if (FUNCTIONS.includes(node.type)) {
      declare(node, (node.params as Node[]).flatMap(patternNames), as('param'))
      declare(node.type === 'FunctionDeclaration' ? outer() : node, patternNames(node.id), as('function'))
    }
    if (node.type === 'ClassDeclaration') declare(block(), patternNames(node.id), as('class'))
    if (node.type === 'ClassExpression') declare(node, patternNames(node.id), as('param'))
    if (node.type === 'CatchClause') declare(node, patternNames(node.param), as('param'))
    if (node.type === 'AssignmentExpression' || ((node.type === 'ForOfStatement' || node.type === 'ForInStatement') && (node.left as Node).type !== 'VariableDeclaration')) {
      const names = patternNames(node.left)
      for (const name of names) {
        changed.add(name)
        if (node.type !== 'AssignmentExpression' || node.operator === '=') free.add(name)
      }
    }
    if (node.type === 'UpdateExpression') for (const name of patternNames(node.argument)) changed.add(name)
    if (node.type === 'UnaryExpression' && node.operator === 'typeof') for (const name of patternNames(node.argument)) free.add(name)
    if (node.type === 'CallExpression') {
      const callee = node.callee as Node
      const object = callee.object as Node | undefined
      if (callee.type === 'MemberExpression' && object?.type === 'Identifier' && MUTATORS.includes(String((callee.property as Node).name))) changed.add(String(object.name))
    }
  })
  return {
    declared: new Set(counts.keys()),
    fixed: (name) => counts.get(name) === 1 && !changed.has(name),
    resolves: (name, parents) => free.has(name) || parents.some((p) => scopes.get(p)?.has(name)),
    early(node, parents) {
      let binding: Binding | undefined
      for (let i = parents.length - 1; i >= 0 && !binding; i--) binding = scopes.get(parents[i])?.get(String(node.name))
      if (!binding || !['let', 'const', 'class', 'var'].includes(binding.kind)) return undefined
      // A function may run later, and a loop may run the setting line first.
      if (nearest(parents, FUNCTIONS) !== binding.owner || (binding.kind === 'var' && nearest(parents, LOOPS))) return undefined
      const init = binding.node.init as Node | undefined
      const above = node.start < binding.node.start || (binding.kind !== 'class' && !!init && node.start >= init.start && node.end <= init.end)
      return above ? (binding.kind === 'var' ? 'undefined' : 'error') : undefined
    },
  }
}
