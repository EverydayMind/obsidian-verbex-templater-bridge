import type { Tag } from './scan'
import type { ProblemFn } from './check'

const BLOCK = /(?:^|\n)---\r?\n((?:(?!---\s*(?:\r?\n|$)).*\r?\n)*?)---(?:\r?\n|$)/g
const lineOf = (text: string, index: number) => 1 + (text.slice(0, index).match(/\n/g) ?? []).length

type Block = { index: number; body: string }

/** The first `---` block whose first filled line looks like a property. */
export function propertiesBlock(text: string): Block | undefined {
  for (const match of text.matchAll(BLOCK)) {
    const first = match[1].split(/\r?\n/).find((line) => line.trim())?.trim() ?? ''
    if (/^[^\s:#][^\n:]*\s*:/.test(first)) return { index: match.index + (match[0].startsWith('\n') ? 1 : 0), body: match[1] }
  }
  return undefined
}

/** Property names the template itself writes. */
export function ownProperties(text: string): Set<string> {
  const names = new Set<string>()
  for (const line of propertiesBlock(text)?.body.split(/\r?\n/) ?? []) {
    const key = /^(["']?)([^\s:#"'-][^:"']*)\1\s*:(?:\s|$)/.exec(line)?.[2]
    if (key) names.add(key.trim())
  }
  return names
}

/** Reports output that would stand before the properties block: a blank line, or text inserted by a tag. */
export function checkFrontmatter(text: string, tags: Tag[], problem: ProblemFn): void {
  const block = propertiesBlock(text)
  if (!block) return
  // Code that writes the output itself above the block, or rebuilds it anywhere, can put the properties first.
  const writes = tags.some((t) => {
    const code = t.kind === 'execution' ? t.code.replace(/\/\*[\s\S]*?\*\//g, '') : ''
    return /\btR\s*=(?!=)/.test(code) || (t.start < block.index && /\btR\s*\+=/.test(code))
  })
  if (writes) return
  let blank = ''
  let inserts = false
  let pos = 0
  for (const tag of tags) {
    if (tag.start >= block.index) break
    let segment = text.slice(pos, tag.start)
    if (tag.openTrim === '-') segment = segment.replace(/\r?\n$/, '')
    if (tag.openTrim === '_') segment = segment.replace(/\s+$/, '')
    blank += segment
    // Renaming and moving give back an empty text.
    if (tag.kind === 'interpolation' && !/^\s*(?:await\s+)?tp\.file\.(?:move|rename)\s*\(/.test(tag.code)) inserts = true
    pos = tag.end
    if (tag.closeTrim === '-') pos += /^\r?\n/.exec(text.slice(pos, pos + 2))?.[0].length ?? 0
    if (tag.closeTrim === '_') while (pos < block.index && /\s/.test(text[pos])) pos++
  }
  blank += text.slice(pos, block.index)
  if ((!blank && !inserts) || /\S/.test(blank)) return
  const cause = inserts
    ? 'A tag above the properties (---) inserts text there, so Obsidian does not read them as properties. Move that tag below the second ---.'
    : 'A blank line stays above the properties (---), so Obsidian does not read them as properties. Close the <%* %> block above with -%> and leave no empty line before ---.'
  problem('frontmatter_not_first', 'warning', lineOf(text, block.index), cause)
}
