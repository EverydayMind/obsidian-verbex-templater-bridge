import type { Setup } from './environment'
import { quote } from './paths'
import { scanTemplate } from './scan'

/** Describe literal cursor marks in the order in which Templater removes them. */
export function cursorStops(text: string, jump: Setup['jump']): string[] {
  const marks = scanTemplate(text).tags.flatMap((tag) => {
    const code = tag.code.trim()
    const match = /^tp\.file\.cursor\(\s*(-?\d+(?:\.\d+)?)?\s*\)$/.exec(code)
    return tag.kind === 'interpolation' && !tag.dynamic && match
      ? [{ tag, code, order: match[1] ?? '', number: Number(match[1] ?? 0) }]
      : []
  })
  if (!marks.length) return []

  const headings: (string | undefined)[] = []
  let heading: string | undefined
  let frontmatter = false
  let fence: { character: string; length: number } | undefined
  const lines = text.split(/\r?\n/)
  lines.forEach((line, index) => {
    if (index === 0 && /^---\s*$/.test(line)) frontmatter = true
    else if (frontmatter && /^(?:---|\.\.\.)\s*$/.test(line)) frontmatter = false
    else if (!frontmatter) {
      const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
      if (fence) {
        if (marker && marker[0] === fence.character && marker.length >= fence.length && /^ {0,3}(?:`+|~+)\s*$/.test(line)) fence = undefined
      } else if (marker) fence = { character: marker[0], length: marker.length }
      else if (/^ {0,3}#{1,6}\s+\S/.test(line)) heading = line.trim()
    }
    headings.push(heading)
  })

  const remaining = marks.sort((a, b) => a.number - b.number)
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
      const before = text.slice(text.lastIndexOf('\n', mark.tag.start - 1) + 1, mark.tag.start).trim()
      const above = headings[mark.tag.line - 1]
      result.push(`${stop}. line ${mark.tag.line} ${mark.code}: ${above ? `under ${quote(above, 40)}` : 'before any heading'}${before ? `, after ${quote(before, 40)}` : ''}`)
    }
  }
  const setting = jump === true
    ? '"Automatic jump to cursor" is on: after the template runs, the cursor goes to stop 1.'
    : jump === false
      ? '"Automatic jump to cursor" is off: the marks stay in the new note as text until the user runs "Templater: Jump to next cursor location", which goes to stop 1 first.'
      : 'Whether the cursor goes to stop 1 by itself depends on "Automatic jump to cursor", which could not be read.'
  return [
    'Cursor stops, in the order Templater goes to them (lowest number first; marks with the same number get a cursor each at the same time):',
    ...result.slice(0, 12),
    ...(result.length > 12 ? [`- and ${result.length - 12} more`] : []),
    setting,
  ]
}
