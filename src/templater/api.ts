export const api: Record<string, Record<string, 'async' | 'sync' | 'property'>> = {
  app: {}, config: { template_file: 'property', target_file: 'property', run_mode: 'property', active_file: 'property' },
  date: { now: 'sync', tomorrow: 'sync', weekday: 'sync', yesterday: 'sync' },
  file: { content: 'property', create_new: 'async', creation_date: 'sync', cursor: 'sync', cursor_append: 'sync', exists: 'async', find_tfile: 'sync', folder: 'sync', include: 'async', last_modified_date: 'sync', move: 'async', path: 'sync', rename: 'async', selection: 'sync', tags: 'property', title: 'property' },
  frontmatter: {}, hooks: { on_all_templates_executed: 'sync' }, obsidian: {},
  system: { clipboard: 'async', prompt: 'async', suggester: 'async', multi_suggester: 'async' },
  user: {}, web: { daily_quote: 'async', random_picture: 'async', request: 'async' },
}
