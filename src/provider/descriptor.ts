import { META_SAVED_NOTE_TRIGGERS } from '../../contracts/agentinterop/saved-note-hint-v1/protocol'
import { JsonObject, PLUGIN_ID } from './protocol'

export const TOOL_NAMES = ['check_template', 'templater_overview'] as const
const keywords = ['templater', '템플레이터', '<%', 'tp.date', 'tp.file', 'tp.system', 'template', '템플릿']
export function buildDescriptor(version: string, hostAdvertises: boolean, savedNoteHintSupported: boolean): JsonObject {
  const meta = (limit: number): JsonObject => ({ 'dev.agentinterop/effect': 'read', 'dev.agentinterop/group': 'core', 'dev.agentinterop/keywords': keywords, 'dev.agentinterop/maxResultChars': limit })
  return {
    provider: { id: PLUGIN_ID, name: 'Verbex Templater Bridge', version, description: 'Reads and checks Templater templates and settings for the Verbex AI agent. It never runs a template.' },
    tools: hostAdvertises ? [{
      name: TOOL_NAMES[0],
      description: 'Checks a Templater template without running it: syntax errors, unknown tp.* functions, missing await, properties that would not be on the first line, file names that cannot be used. Also lists what the template asks, renames, moves, sends or changes, and the values its date and file-name expressions give now. "path": an existing template or note, or a folder to check every template in it. Add "text" to check a draft in place of that file\'s content. With "answers" (the user\'s answers to what it asks, in the order it numbers them) it also gives the values and the note name that follow from them, still without running anything. It never runs code and never changes files.',
      inputSchema: { type: 'object', additionalProperties: false, required: ['path'], properties: { path: { type: 'string', minLength: 1, maxLength: 512, description: 'Vault path of a Markdown (.md) file, or of a folder of templates.' }, text: { type: 'string', maxLength: 60000, description: 'Draft template to check instead of the content of that file.' }, answers: { type: 'array', items: { type: 'string', maxLength: 200 }, maxItems: 20, description: 'User answers in the order the template asks for them.' } } },
      _meta: { ...meta(12000), ...(savedNoteHintSupported ? { [META_SAVED_NOTE_TRIGGERS]: ['<%'] } : {}) },
    }, {
      name: TOOL_NAMES[1],
      description: "Shows this vault's Templater setup: the template folder and the templates in it, the user script functions, whether Templater runs by itself on new notes, and the folder rules. Call it before saving a new template to learn the folder. It reads settings and file names, not note contents.",
      inputSchema: { type: 'object', additionalProperties: false, properties: {} }, _meta: meta(6000),
    }] : [],
  }
}
