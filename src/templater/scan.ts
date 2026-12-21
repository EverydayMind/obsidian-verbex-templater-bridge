import { tokenizer } from 'acorn'

export interface Tag {
  kind: 'interpolation' | 'execution'
  openTrim: string
  closeTrim: string
  dynamic: boolean
  code: string
  codeOffset: number
  start: number
  end: number
  line: number
}

export function scanTemplate(text: string): { tags: Tag[]; unclosed?: { offset: number; line: number; column: number } } {
  const tags: Tag[] = []
  let pos = 0
  let line = 1
  while (true) {
    const start = text.indexOf('<%', pos)
    if (start < 0) break
    line += (text.slice(pos, start).match(/\n/g) ?? []).length
    const end = text.indexOf('%>', start + 2)
    const location = { offset: start, line, column: start - text.lastIndexOf('\n', start - 1) }
    if (end < 0) return { tags, unclosed: location }
    let begin = start + 2
    const openTrim = /[-_]/.test(text[begin] ?? '') ? text[begin++] : ''
    const kind = text[begin] === '*' ? (begin++, 'execution' as const) : 'interpolation' as const
    const finish = /[-_]/.test(text[end - 1] ?? '') ? end - 1 : end
    const code = text.slice(begin, finish)
    if (code.includes('<%')) {
      try {
        const protectedRanges: [number, number][] = []
        const tokens = tokenizer(code, {
          ecmaVersion: 'latest', allowAwaitOutsideFunction: true,
          onComment: (_block, _text, start, end) => protectedRanges.push([start, end]),
        })
        while (true) {
          const token = tokens.getToken()
          if (token.type.label === 'eof') break
          if (['string', 'template', 'regexp'].includes(token.type.label)) protectedRanges.push([token.start, token.end])
        }
        let nested = code.indexOf('<%')
        while (nested >= 0) {
          if (!protectedRanges.some(([start, end]) => nested >= start && nested < end)) return { tags, unclosed: location }
          nested = code.indexOf('<%', nested + 2)
        }
      } catch {
        const nested = code.indexOf('<%')
        if (nested >= 0 && code.slice(0, nested).includes('\n')) return { tags, unclosed: location }
      }
    }
    tags.push({ kind, openTrim, closeTrim: finish === end ? '' : text[finish], dynamic: /^\s*\+/.test(code), code, codeOffset: begin, start, end: end + 2, line })
    line += (text.slice(start, end + 2).match(/\n/g) ?? []).length
    pos = end + 2
  }
  return { tags }
}
