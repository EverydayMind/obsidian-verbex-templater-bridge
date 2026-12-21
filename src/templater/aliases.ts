import type { Node } from './program'
import { memberPath } from './values'

const WINDOWS = ['window', 'globalThis', 'self', 'activeWindow']
/** Longer than every path the check knows. It also keeps a long chain of names small. */
const MAX_DEPTH = 8

/** The usual spelling of a path: window.fetch is fetch, tp.app.vault is app.vault. */
const usual = (path: string[]): string[] => {
  const rest = path.length > 1 && WINDOWS.includes(path[0]) ? path.slice(1) : path
  return rest[0] === 'tp' && rest[1] === 'app' ? rest.slice(1) : rest
}

/** Whether the template itself sets this name for the place being read. */
export type IsLocal = (name: string) => boolean

/** Names that only stand for a longer path, as in const { vault } = app or const file = tp.config.target_file. */
export class Aliases {
  private readonly paths = new Map<string, string[]>()

  add(id: Node, init: Node | undefined, fixed: (name: string) => boolean, isLocal: IsLocal): void {
    // const app = this.app also gives the app of the window.
    const ownApp = init?.type === 'MemberExpression' && (init.object as Node).type === 'ThisExpression' && (init.property as Node).name === 'app'
    const path = ownApp ? ['app'] : this.path(init, isLocal)
    if (!path) return
    const set = (name: Node, target: string[]) => {
      if (name.type === 'Identifier' && fixed(String(name.name)) && target.length <= MAX_DEPTH) this.paths.set(String(name.name), target)
    }
    if (id.type === 'Identifier') set(id, path)
    if (id.type !== 'ObjectPattern') return
    for (const property of id.properties as Node[]) {
      if (property.type !== 'Property' || property.computed) continue
      const key = property.key as Node
      set(property.value as Node, usual([...path, String(key.name ?? key.value)]))
    }
  }

  /** The path a node stands for, or undefined for something the template made itself. */
  path(node: Node | undefined, isLocal: IsLocal): string[] | undefined {
    const path = memberPath(node)
    if (!path) return undefined
    if (!isLocal(path[0])) return usual(path)
    const target = this.paths.get(path[0])
    return target && usual([...target, ...path.slice(1)])
  }
}
