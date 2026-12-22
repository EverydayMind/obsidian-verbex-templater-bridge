import { describe, expect, it } from 'vitest'
import moment from 'moment'
import 'moment/locale/ko'
import codeCases from './fixtures/templater-2.27.0-code.json'
import fixture from './fixtures/templater-2.27.0.json'
import { checkTemplate } from '../src/templater/check'
import type { MomentFactory } from '../src/templater/values'

moment.locale('ko')
const factory = moment as unknown as MomentFactory
const now = Object.assign(() => moment(fixture.now), { duration: moment.duration }) as unknown as MomentFactory
const env = { notePath: fixture.note, titleKnown: true, now, moment: factory, userFunctions: ['dday'] }

describe('Templater 2.27 fixtures', () => {
  for (const item of fixture.cases) it(item.id, () => {
    const report = checkTemplate(item.template, env)
    expect([...new Set(report.problems.map(p => p.code))].sort()).toEqual([...(item.expect ?? [])].sort())
    if (['now', 'weekdayMon', 'weekdayFri', 'weekdaySun', 'weekdayNext', 'ref', 'p1m', 'p1w', 'koFormat', 'koFormatDd', 'week', 'weekKo', 'quarter', 'title', 'folder', 'folderAbs', 'path', 'moment'].includes(item.id)) expect(report.values[0]?.value).toBe(item.result)
    if (item.id === 'literal') expect(report.values).toEqual([])
  })
})

describe('safe templates', () => {
  for (const template of [
    '<% tp.file.missing?.x %>', '<% typeof tp.file.missing %>', '<%* if (tp.file.missing) {} %>', '<% tp.file.missing || "fallback" %>',
    '<%* const x = tp.system.prompt("x"); await x %>', '<%* const x = tp.system.prompt("x") %><% x %>',
    'Body\n---\nkey: value\n---', '<%* if (true) { %>yes<%* } else { %>no<%* } %>',
    '<%* const a = 1;\nconst b = 2;\ntR += a + b %>', '---\na: 1\n---', '<% "<%" %>',
  ]) it(template, () => expect(checkTemplate(template, env).problems.filter(p => p.severity !== 'info')).toEqual([]))
  it('handles large templates promptly', () => {
    for (const template of ['x'.repeat(200_000), '<% tp.file.title %>'.repeat(2000)]) {
      const start = performance.now()
      checkTemplate(template, env)
      expect(performance.now() - start).toBeLessThan(300)
    }
  })
})
describe('diagnostics and actions', () => {
  const cases: [string, string][] = [
    ['<%* tp.file.rename("a:b") %>', 'bad_file_name'],
    ['<%* tp.file.rename("ok") %>', 'not_awaited_change'],
    ['<% await tp.file.move("folder/note.md") %>', 'move_with_extension'],
    ['<% await tp.file.include("note") %>', 'include_not_link'],
    ['<% await tp.file.include("[[missing]]") %>', 'include_missing'],
    ['<% tp.file.unknown() %>', 'unknown_member'],
    ['<% tp.file.unknown %>', 'undefined_member'],
    ['<% tp.file.title() %>', 'not_a_function'],
    ['<% tp.user.unknown() %>', 'unknown_user_function'],
    ['<%* tR += "x" + tp.system.prompt("x") %>', 'missing_await'],
    ['<%* const x = tp.system.prompt("x"); tR += "x" + x %>', 'missing_await'],
    ['<%* if (true) { %>', 'program_syntax'],
    ['<% tp.date.now(); %>', 'expression_syntax'],
    ['<% no end', 'unclosed_tag'],
    ['<%+ 1 %>', 'dynamic_command'],
    ['<% date.now() %>', 'unknown_global'],
    ['{{title}} <% tp.file.title %>', 'core_placeholder'],
    ['<%* const x = 1 %>\n---\na: 1\n---', 'frontmatter_not_first'],
  ]
  for (const [template, code] of cases) it(code, () => {
    expect(checkTemplate(template, { ...env, resolveLink: () => false }).problems.map(p => p.code)).toContain(code)
  })
  it('records representative actions', () => {
    const template = '<%* await tp.system.prompt("Question", "Default"); await tp.file.rename("Name"); fetch("https://example.com"); app.vault.read(file) %>'
    expect(checkTemplate(template, env).actions.map(a => a.type)).toEqual(['asks', 'renames', 'network', 'reads_vault'])
  })
  it('does not mistake a string in an execution tag for an unclosed tag', () => {
    expect(checkTemplate('<%* const x = "<%" %>', env).problems).toEqual([])
  })
})

describe('review regressions', () => {
  const codes = (template: string) => checkTemplate(template, env).problems.map(p => p.code)
  it('recognizes local bindings and missing globals', () => {
    expect(codes('<%* const date = moment() %><% date.format("YYYY") %>')).not.toContain('unknown_global')
    expect(codes('<% date.now() %>')).toContain('unknown_global')
  })
  it('only checks name-producing text', () => {
    expect(codes('<% await tp.file.rename(title.replace(/:/g, "")) %>')).not.toContain('bad_file_name')
    expect(codes('<% await tp.file.rename("14:30") %>')).toContain('bad_file_name')
  })
  it('protects strings and detects nested tags', () => {
    expect(codes('<%* const s = "<% x"; %>')).not.toContain('unclosed_tag')
    expect(codes('<% broken\n<% 1 %>')).toContain('unclosed_tag')
  })
  it('ignores property names when tracking promise uses', () => {
    expect(codes('<%* const name = tp.system.prompt("x"); tR += obj.name + "x" %>')).not.toContain('missing_await')
    expect(codes('<%* const name = tp.system.prompt("x"); tR += name + "x" %>')).toContain('missing_await')
  })
  it('keeps distinct messages on the same line', () => {
    expect(checkTemplate('<% date.now() + file.foo() %>', env).problems.filter(p => p.code === 'unknown_global')).toHaveLength(2)
    expect(checkTemplate('<% date.now() + date.now() %>', env).problems.filter(p => p.code === 'unknown_global')).toHaveLength(1)
  })
  it('does not compute reassigned variables or mutated moments', () => {
    expect(checkTemplate('<%* let k = "a"; k = "b" %><% k %>', env).values).toEqual([])
    expect(checkTemplate('<%* const d = moment(); d.add(1,"day") %><% d.format() %>', env).values).toEqual([])
    expect(checkTemplate('<%* const k = "a" %><% k %>', env).values[0].value).toBe('a')
    expect(checkTemplate('<% moment().startOf("month").format("YYYY-MM-DD") %>', env).values[0].value).toBe('2026-12-01')
  })
  it('computes only known vault paths', () => {
    expect(checkTemplate('<% tp.file.path() %>', env).values).toEqual([])
    expect(checkTemplate('<% tp.file.path(true) %>', env).values).toHaveLength(1)
    expect(checkTemplate('<% tp.file.title + tp.file.folder() %>', { ...env, titleKnown: false }).values).toEqual([])
  })
  it('requires await before promise member access', () => {
    expect(checkTemplate('<% tp.system.prompt("a").trim() %>', env).problems.find(p => p.code === 'missing_await')?.severity).toBe('error')
    expect(codes('<% tp.system.prompt("a").then(x => x) %>')).not.toContain('missing_await')
  })
  it('grades dynamic expressions and reference dates', () => {
    const template = { ...env, titleKnown: false }
    expect(checkTemplate('<%+ tp.date.now("YYYY-MM-DD") %>', template).problems[0].severity).toBe('warning')
    expect(checkTemplate('<%+ 2026 %>', template).problems[0].severity).toBe('info')
    expect(checkTemplate('<%+ tp.date.now("YYYY-MM-DD") %>', env).problems[0].message).toContain('reading view')
    expect(codes('<% tp.date.now("YYYY", 0, "bad", "YYYY-MM-DD") %>')).toContain('bad_reference_date')
    expect(codes('<% tp.date.now("YYYY", 0, "2026-12-22", "YYYY-MM-DD") %>')).not.toContain('bad_reference_date')
  })
  it('checks correct name arguments and extensions', () => {
    expect(codes('<% await tp.file.create_new("a:b", "ok") %>')).not.toContain('bad_file_name')
    expect(codes('<% await tp.file.create_new("template", "a:b") %>')).toContain('bad_file_name')
    expect(codes('<% await tp.file.rename("a.md") %>')).toContain('move_with_extension')
    expect(codes('<% await tp.file.rename("a") %>')).not.toContain('move_with_extension')
  })
  it('detects empty tags and actions', () => {
    expect(codes('<%%>')).toContain('empty_tag')
    expect(codes('<% 1 %>')).not.toContain('expression_syntax')
    expect(checkTemplate('<%* new XMLHttpRequest(); new WebSocket("x"); import("x") %>', env).actions.map(a => a.type)).toEqual(['network', 'network', 'unreadable_code'])
    expect(checkTemplate('<% 1 %>', env).actions).toEqual([])
  })
  it('warns for empty interpolations without stopping the program', () => {
    const report = checkTemplate('앞 <% %> 뒤\n둘째 <%- %> 줄', env)
    expect(report.problems.map((p) => [p.code, p.severity, p.message])).toEqual(Array.from({ length: 2 }, () => ['empty_tag', 'warning', 'This tag is empty: Templater writes the word "undefined" here. Write an expression in it or remove the tag.']))
    expect(checkTemplate('<%* %>', env).problems).toEqual([])
  })
})

describe('names and properties', () => {
  const known = { ...env, isGlobal: (name: string) => ['console', 'window', 'Math', 'undefined', 'Notice'].includes(name) }
  const codes = (template: string, titleKnown = true) => checkTemplate(template, { ...known, titleKnown }).problems.map((p) => p.code)
  it('reports a name nobody declares, as the engine stops on it', () => {
    expect(codes('<% title %>')).toEqual(['unknown_name'])
    expect(checkTemplate('<% title %>', known).problems[0].message).toContain('tp.file.title')
    expect(checkTemplate('<% 표현식 %>', known).problems[0].severity).toBe('error')
  })
  it('accepts declared, assigned, global, guarded and non-variable names', () => {
    for (const template of [
      '<%* const title = "a" -%>\n<% title %>', '<%* title = "a" -%>\n<% title %>', '<%* for (const f of [1]) { tR += f } %>', '<%* const { a, b: c } = { a: 1, b: 2 }; tR += a + c %>',
      '<%* function add(x) { return x + 1 } tR += add(1) %>', '<% [1, 2].map((n) => n * 2).join() %>', '<% typeof title %>', '<%* try { x() } catch (e) { tR += e } function x() {} %>',
      '<% Math.max(1, 2) %>', '<%* new Notice("a") %>', '<% ({ key: 1 }).key %>', '<%* outer: for (;;) { break outer } %>', '<%* class A {} new A() %>',
    ]) expect(codes(template), template).toEqual([])
  })
  it('does not guess without knowledge of the window', () => {
    expect(checkTemplate('<% title %>', env).problems).toEqual([])
  })
  it('warns when a template reads a property that it writes itself', () => {
    const template = '---\norg: <% await tp.system.prompt("기관") %>\n---\n# <% tp.frontmatter.org %>'
    expect(codes(template, false)).toEqual(['own_property'])
    expect(codes(template, true)).toEqual([])
    expect(codes('---\norg: a\n---\n<% tp.frontmatter.status %> <% tp.frontmatter.org ?? "없음" %>', false)).toEqual([])
  })
  it('names the cause when the properties are not first', () => {
    const message = (template: string) => checkTemplate(template, known).problems.find((p) => p.code === 'frontmatter_not_first')?.message
    expect(message('<%* const a = 1; %>\n---\nx: 1\n---')).toContain('-%>')
    expect(message('<% await tp.file.include("[[머리말]]") %>\n---\nx: 1\n---')).toContain('below the second ---')
    expect(message('<%* const a = 1; -%>\n---\nx: 1\n---')).toBeUndefined()
    expect(message('<%* const a = 1; _%>\n\n\n---\nx: 1\n---')).toBeUndefined()
  })
  it('keeps the code of a value that reading cannot determine', () => {
    const actions = checkTemplate('<%* const u = await tp.system.prompt("주소"); await requestUrl(u + "/x"); await tp.file.move("회의/" + u) %>', known).actions
    expect(actions.find((a) => a.type === 'network')?.code).toBe('u + "/x"')
    expect(actions.find((a) => a.type === 'moves_to')?.code).toBe('"회의/" + u')
  })
})

describe('code that Templater 2.27 ran', () => {
  const known = { ...env, isGlobal: (name: string) => name in globalThis || ['window', 'Notice'].includes(name) }
  // Only running the template shows these: an order of lines, a file that is missing, an open editor.
  const unseen = ['tpDestrMissingCall', 'promiseOutput', 'includeMissing', 'selectionCall', 'asiHazard', 'fnUsesLaterEarlyCall']
  for (const item of codeCases.cases) it(item.id, () => {
    const errors = checkTemplate(item.template, known).problems.filter((p) => p.severity === 'error').map((p) => p.code)
    if (item.stops && !unseen.includes(item.id)) expect(errors).not.toEqual([])
    else expect(errors).toEqual([])
  })
  it('says where a name set inside a block exists', () => {
    expect(checkTemplate('<%* if (true) { const a = 1 } -%>\n<% a %>', known).problems[0].message).toContain('inside { }')
  })
  it('does not mix up a parameter with a variable of the same name', () => {
    expect(checkTemplate('<%* const x = tp.system.prompt("a"); const f = (x) => "b" + x; tR += f(await x) %>', known).problems).toEqual([])
  })
  it('says to move the block when a name is used above it, and gives no value for that line', () => {
    const report = checkTemplate('---\ntitle: <% name %>\n---\n<%* const name = "a" %>\n# <% name %>', known)
    expect(report.problems.map((p) => [p.code, p.line])).toEqual([['used_before_set', 2]])
    expect(report.problems[0].message).toContain('-%>')
    expect(report.values.map((v) => v.line)).toEqual([5])
    expect(checkTemplate('[<% v %>]<%* var v = 2 %>', known).problems.map((p) => p.severity)).toEqual(['warning'])
  })
  it('takes output written below the properties as no reason to skip them', () => {
    const codes = (template: string) => checkTemplate(template, known).problems.map((p) => p.code)
    expect(codes('<%* const a = 1 %>\n---\nx: 1\n---\n<%* tR += a %>')).toEqual(['frontmatter_not_first'])
    expect(codes('<%* /* tR += "" */ %>\n---\nx: 1\n---')).toEqual(['frontmatter_not_first'])
    expect(codes('<%* const a = 1 %>\n---\nx: 1\n---\n<%* tR = tR.trim() %>')).toEqual([])
  })
  it('names the way out when tp. is missing', () => {
    const message = (template: string) => checkTemplate(template, known).problems[0]?.message
    expect(message('<% file.title %>')).toContain('Write tp.file.title.')
    expect(message('<% date.now("YYYY") %>')).toContain('Write tp.date.now.')
    expect(message('<% date.format("YYYY") %>')).toContain('Write one of tp.date.now')
    expect(message('<% date.format("YYYY") %>')).not.toContain('tp.date.format')
    expect(message('<% frontmatter.status %>')).toContain('Write tp.frontmatter.status.')
    expect(message('<%* const file = 1; tR += file.x %>')).toBeUndefined()
  })
  it('warns when a Promise is tested, joined or read', () => {
    const codes = (template: string) => checkTemplate(template, known).problems.map((p) => `${p.severity} ${p.code}`)
    expect(codes('<%* if (!tp.file.exists("a.md")) { tR += "x" } %>')).toEqual(['warning missing_await'])
    expect(codes('<%* const p = tp.file.exists("a.md"); if (p && 1) { tR += "x" } %>')).toEqual(['warning missing_await'])
    expect(codes('<%* tR += tp.file.include("[[a]]") %>')).toEqual(['warning missing_await'])
    expect(codes('<%* const p = tp.system.prompt("a"); tR += p.trim() %>')[0]).toBe('error missing_await')
    expect(codes('<%* const p = tp.system.prompt("a"); await p.then((x) => { tR += x }) %>')).toEqual([])
  })
  it('asks for both lists of a suggester', () => {
    const codes = (template: string) => checkTemplate(template, known).problems.map((p) => p.code)
    expect(codes('<% await tp.system.suggester(["a", "b"]) %>')).toEqual(['suggester_values'])
    expect(codes('<% await tp.system.suggester(["a", "b"], ["a", "b"]) %>')).toEqual([])
    expect(codes('<%* const lists = [["a"], ["a"]]; tR += await tp.system.suggester(...lists) %>')).toEqual([])
  })
  it('reads the member of a Promise in brackets', () => {
    expect(checkTemplate('<% tp.system.prompt("a")["then"]((x) => x) %>', known).problems).toEqual([])
    expect(checkTemplate('<% tp.system.prompt("a")["trim"]() %>', known).problems[0].message).toContain('.trim')
  })
  it('accepts a name whose error is caught', () => {
    expect(checkTemplate('<%* try { tR += nothere } catch (e) { tR += "x" } %>', known).problems).toEqual([])
    expect(checkTemplate('<%* try { tR += 1 } finally { tR += nothere } %>', known).problems.map((p) => p.code)).toEqual(['unknown_name'])
  })
})
