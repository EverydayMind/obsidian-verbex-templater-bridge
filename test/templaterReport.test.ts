import moment from 'moment'
import { describe, expect, it } from 'vitest'
import type { FileEntry } from '../src/templater/paths'
import { cleanPath, isInside, quote } from '../src/templater/paths'
import { readEnvironment } from '../src/templater/environment'
import { overviewText } from '../src/templater/overview'
import { describeAction, MAX_REPORT_CHARS } from '../src/templater/report'
import { checkTemplateTool, ToolError, type ToolPorts } from '../src/templater/tools'
import type { MomentFactory } from '../src/templater/values'

const notes: Record<string, string> = {
  '템플릿/회의록.md': '<%*\nconst name = await tp.system.prompt("회의명");\nawait tp.file.move("회의/" + tp.date.now("YYYY-MM-DD HH:mm") + " " + name);\n%>\n---\nkind: a\n---\n# <% name %>',
  '템플릿/간단.md': '# <% tp.file.title %>\n<% tp.date.now("YYYY") %>',
  '템플릿/글만.md': '# 제목',
  '템플릿/하위/외부.md': '<%* await requestUrl("https://example.invalid/" + tp.file.title) %>',
  '노트/남은 코드.md': '작성일: <% tp.date.now("YYYY-MM-DD") %>',
}
const entries: FileEntry[] = ['템플릿', '템플릿/하위', '노트', '빈 폴더'].map((path) => ({ path, folder: true })).concat(Object.keys(notes).map((path) => ({ path, folder: false })), [{ path: '스크립트/dday.js', folder: false }])
const settings = {
  templates_folder: '템플릿', user_scripts_folder: '스크립트', trigger_on_file_creation_mode: 'folder', only_trigger_for_matching_files: false,
  folder_templates: [{ folder: '노트', template: '템플릿/간단.md' }, { folder: '회의', template: '템플릿/없음.md' }], file_templates: [], ignore_folders_on_creation: [{ folder: '보관' }],
  auto_jump_to_cursor: false, startup_templates: [], templates_pairs: [['push', 'git push SECRET']],
}
const app = (local: Record<string, unknown> | null, over: Record<string, unknown> = {}) => ({
  plugins: { plugins: { 'templater-obsidian': { manifest: { version: '2.27.0' }, settings: { ...settings, ...over } } } },
  loadLocalStorage: () => local,
})
const reads: string[] = []
const ports = (over: Partial<ToolPorts> = {}): ToolPorts => ({
  app: app({}), files: () => entries, resolve: () => true, moment: moment as unknown as MomentFactory,
  read: async (path) => { reads.push(path); return notes[path] }, ...over,
})
const setup = (local: Record<string, unknown> | null = {}, over = {}) => readEnvironment(app(local, over), entries.map((f) => f.path))
const run = (args: unknown, over: Partial<ToolPorts> = {}) => checkTemplateTool(ports(over), setup(), args)
const failure = async (args: unknown) => { try { await run(args) } catch (error) { return error as ToolError } throw new Error('expected an error') }

describe('paths', () => {
  it('cleans what a model may write and never matches a sibling folder', () => {
    expect(cleanPath(' /템플릿\\하위/ ')).toBe('템플릿/하위')
    expect(cleanPath('./a.md')).toBe('a.md')
    expect(isInside('템플릿2/a.md', '템플릿')).toBe(false)
    expect(isInside('템플릿/a.md', '템플릿/')).toBe(true)
    expect(isInside('a.md', '')).toBe(false)
    expect(isInside('a.md', '/')).toBe(true)
    expect(quote('가'.repeat(200))).toHaveLength(123)
  })
})

describe('check_template', () => {
  it('reports problems, what it does and values of one template', async () => {
    const { text, evidence } = await run({ path: '템플릿/회의록' })
    expect(evidence).toEqual(['템플릿/회의록.md'])
    expect(text).toMatch(/^템플릿\/회의록\.md: 2 template command\(s\)\. 1 error\(s\), 1 warning\(s\)\./)
    expect(text).toContain('A file name cannot contain :')
    expect(text).toContain('line 5 [warning]')
    expect(text).toContain('asks the user for text: "회의명"')
    expect(text).toContain('moves the note to the result of')
    expect(text).toContain('replace_in_file')
  })
  it('says where a user function that is still missing belongs', async () => {
    expect((await run({ path: 'x.md', text: '<% tp.user.분기() %>' })).text).toContain('Until 분기.js is saved in the script folder "스크립트"')
  })
  it('says a template without problems was not run and leaves out values that depend on the new name', async () => {
    const { text } = await run({ path: '템플릿/간단.md' })
    expect(text).toContain('No problems found by reading the code. The template was not run.')
    expect(text).toContain(`"tp.date.now(\\"YYYY\\")" = "${moment().format('YYYY')}"`)
    expect(text).toContain("depend on the new note's name")
    expect(text).not.toContain('replace_in_file')
  })
  it('explains code left in an ordinary note', async () => {
    expect((await run({ path: '노트/남은 코드.md' })).text).toContain('not in the template folder "템플릿"')
    expect((await run({ path: '템플릿/글만.md' })).text).toContain('nothing to do here')
  })
  it('checks a draft for a new and for an existing file without reading it', async () => {
    reads.length = 0
    const fresh = await run({ path: '템플릿/새 템플릿.md', text: '<% tp.date.today() %>' })
    expect(fresh.text).toContain('(draft, not saved yet)')
    expect(fresh.text).toContain('tp.date.today does not exist')
    expect(fresh.evidence).toEqual([])
    expect((await run({ path: '템플릿/간단.md', text: '<% 1 + 1 %>' })).text).toContain('(draft text, not the saved content)')
    expect(reads).toEqual([])
  })
  it('checks every template of a folder and names the files it read', async () => {
    const { text, evidence } = await run({ path: '템플릿/' })
    expect(evidence).toEqual(['템플릿/간단.md', '템플릿/글만.md', '템플릿/하위/외부.md', '템플릿/회의록.md'])
    expect(text).toContain('4 file(s) checked, 1 with problems')
    expect(text).toContain('No problems found by reading the code (2): 템플릿/간단.md, 템플릿/하위/외부.md')
    expect(text).toContain('No Templater code (1): 템플릿/글만.md')
    expect((await run({ path: '빈 폴더' })).text).toContain('contains no Markdown files')
  })
  it('stays inside the result limit', async () => {
    const long = Array.from({ length: 400 }, (_, i) => `<% tp.date.none${i}() %>`).join('\n')
    expect((await run({ path: 'x.md', text: long })).text.length).toBeLessThanOrEqual(MAX_REPORT_CHARS)
    const many = Object.fromEntries(Array.from({ length: 130 }, (_, i) => [`많음/${String(i).padStart(3, '0')}.md`, '<% tp.date.none() %>\n<% tp.file.none() %>']))
    const folder = await checkTemplateTool(ports({ files: () => [{ path: '많음', folder: true }, ...Object.keys(many).map((path) => ({ path, folder: false }))], read: async (path) => many[path] }), setup(), { path: '많음' })
    expect(folder.text.length).toBeLessThanOrEqual(MAX_REPORT_CHARS)
    expect(folder.text).toContain('30 more files not checked')
    expect(folder.evidence).toHaveLength(100)
  })
  it('refuses code nested deeper than it can follow instead of calling it an error of the template', async () => {
    const deep = `<% ${'('.repeat(20000)}1${')'.repeat(20000)} %>`
    expect(await failure({ path: 'x.md', text: deep })).toMatchObject({ code: 'SOURCE_LIMIT', message: expect.stringContaining('nested too deeply') as string })
    const folder = await checkTemplateTool(ports({ files: () => [{ path: '깊음', folder: true }, { path: '깊음/a.md', folder: false }], read: async () => deep }), setup(), { path: '깊음' })
    expect(folder.text).toContain('nested too deeply (1): 깊음/a.md')
    const doubling = `<%* const a0 = "xxxxxxxxxx"; ${Array.from({ length: 40 }, (_, i) => `const a${i + 1} = a${i} + a${i};`).join(' ')} -%>\n<% a40 %>`
    expect((await run({ path: 'x.md', text: doubling })).text).toContain('No problems found')
  })
  it('stops at the first file after a cancelled read', async () => {
    let count = 0
    const call = checkTemplateTool(ports({ read: async (path) => { count++; return notes[path] } }), setup(), { path: '템플릿' }, () => count > 0)
    await expect(call).rejects.toMatchObject({ code: 'CANCELLED' })
    expect(count).toBe(1)
  })
  it('gives usable errors', async () => {
    expect(await failure({ path: '없는 폴더/간단.md' })).toMatchObject({ code: 'NOT_FOUND', message: expect.stringContaining('템플릿/간단.md') as string })
    expect((await failure({ path: '전혀없음' })).message).toContain('templater_overview')
    expect(await failure({})).toMatchObject({ code: 'INVALID_ARGUMENT' })
    expect(await failure({ path: '../a.md' })).toMatchObject({ code: 'INVALID_ARGUMENT' })
    expect(await failure({ path: '템플릿', text: 'x' })).toMatchObject({ code: 'INVALID_ARGUMENT' })
    expect(await failure({ path: '스크립트/dday.js' })).toMatchObject({ code: 'INVALID_ARGUMENT' })
    expect(await failure({ path: 'a.md', file: 1 })).toMatchObject({ message: expect.stringContaining('"file"') as string })
  })
  it('describes network requests with the code of the address', () => {
    expect(describeAction({ type: 'network', line: 1, code: 'base + key' })).toBe('sends a network request to the result of "base + key"')
    expect(describeAction({ type: 'asks', line: 1, name: 'suggester', options: ['가', '나'] })).toBe('asks the user to choose from "가", "나"')
    expect(describeAction({ type: 'unreadable_code', line: 1 })).toContain('cannot be followed')
  })
})

describe('templater_overview', () => {
  it('shows the folder, functions, rules and template names, never command text or note content', () => {
    reads.length = 0
    const text = overviewText(setup({ trigger_on_file_creation: true, enable_system_commands: true }), entries)
    expect(text).toContain('Template folder: "템플릿". New templates go there.')
    expect(text).toContain('tp.user.dday')
    expect(text).toContain('tp.user.push')
    expect(text).not.toContain('SECRET')
    expect(text).toContain('creation"): on.')
    expect(text).toContain('is run immediately')
    expect(text).toContain('"회의" -> "템플릿/없음.md" (file not found)')
    expect(text).toContain('Templates (4):\n- 템플릿/간단.md')
    expect(reads).toEqual([])
  })
  it('says that rules are unused while the automatic run is off, and asks when no folder is set', () => {
    expect(overviewText(setup(null), entries)).toContain('saved, but not used with the settings above')
    expect(overviewText(setup(null, { templates_folder: '' }), entries)).toContain('Ask the user')
    expect(overviewText(setup(null, { templates_folder: 3 }), entries)).toContain('Template folder: unknown')
  })
  it('does not call a device setting off when it cannot be read', () => {
    const broken = readEnvironment({ ...app({}), loadLocalStorage: () => { throw new Error('no') } }, [])
    expect(broken.system).toBeUndefined()
    expect(broken.userFunctions).toBeUndefined()
    expect(overviewText(broken, entries)).toContain('creation"): unknown')
    expect(setup(null).trigger).toBe(false)
    expect(setup(null, { trigger_on_file_creation: true }).trigger).toBe(true)
  })
  it('tells which rules are used in each matching mode', () => {
    const rules = { file_templates: [{ regex: '^주간', template: '템플릿/간단.md' }] }
    const text = (mode: string) => overviewText(setup({ trigger_on_file_creation: true }, { ...rules, trigger_on_file_creation_mode: mode }), entries)
    expect(text('folder')).toContain('"Folder templates" rules (used')
    expect(text('folder')).toContain('"File regex templates" rules (saved, but not used')
    expect(text('regex')).toContain('"File regex templates" rules (used')
    expect(text('none')).not.toContain('rules (used')
  })
  it('finds user scripts anywhere when the script folder is the whole vault', () => {
    expect(setup({}, { user_scripts_folder: '/' }).userFunctions).toEqual(['dday'])
  })
  it('keeps the template names when the settings are very long', () => {
    const pairs = Array.from({ length: 100 }, (_, i) => [`function_${i}${'x'.repeat(70)}`, ''])
    const text = overviewText(setup({ enable_system_commands: true }, { templates_pairs: pairs }), entries)
    expect(text.length).toBeLessThanOrEqual(6000)
    expect(text).toContain('and 60 more')
    expect(text).toContain('- 템플릿/간단.md')
  })
  it('stays inside its limit with many long names', () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ path: `템플릿/${'긴 이름 '.repeat(12)}${i}.md`, folder: false }))
    const text = overviewText(setup(), many)
    expect(text.length).toBeLessThanOrEqual(6000)
    expect(text).toMatch(/\d+ more templates not shown\./)
  })
})
