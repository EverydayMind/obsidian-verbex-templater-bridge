# Verbex Templater Bridge

An Obsidian plugin that gives the [Verbex](https://github.com/everydaymind) AI agent a **guide to Templater templates and `tp.*` syntax**. It runs no templates and offers no tools.

It is a small Skill-only provider for the agentinterop protocol (v1). It has no commands, no editor features and no network access.

## Requirements

- **Verbex 0.2.0 or later** (the first Verbex release that hosts Bridges; it advertises `host-capabilities-v1`). Without it the Bridge offers nothing and shows one notice per session when an older Verbex is enabled: "Verbex Templater Bridge needs a newer Verbex."
- **Templater** (`templater-obsidian`) enabled. The Skill declares it as required, so Verbex uses the guide only while Templater is enabled. The `tp.*` functions the guide names were checked against Templater 2.27.0.

## What it adds to Verbex

- The **Obsidian Templater Guide** Skill (English and Korean): the `<% %>` / `<%* %>` syntax, the `tp.date`, `tp.file`, `tp.system`, `tp.frontmatter` and `tp.obsidian` modules, template examples and setup hints.
- No tools. Verbex shows the plugin on its approval screen as a Skill-only provider.

## What it does not do

- It never runs Templater, `tp.*` code, user scripts or any template.
- It does not read Templater's settings (template folder, folder templates).
- Creating a note from a template is done by the person in Obsidian. The agent can write a template file, or a plain Markdown note with the values filled in, through Verbex's normal file-write approval.

## Settings

The settings tab only shows status: whether Verbex supports the Bridge, whether Templater is enabled (and its version), and the Skills offered to Verbex.

## Build

```
npm ci
npm run typecheck
npm run lint
npm run lint:no-node-types   # lint as the Obsidian review bot does, without @types/node
npm test
npm run build        # main.js and dist/ (not minified, on purpose)
npm run build:repro  # builds twice and compares hashes
npm run release:check
```

The Skill data in `src/provider/agent-assets.generated.json` is generated from `agent-skills/` by the Verbex generator (`npx tsx scripts/plugin-skills.ts generate|check <this repository>` from the Verbex repository). The copy of the `host-capabilities-v1` contract in `contracts/` is owned by Verbex and compared with its manifest by `npm test`.

## License

MIT
