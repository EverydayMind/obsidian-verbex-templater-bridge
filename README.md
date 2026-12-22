# Verbex Templater Bridge

An Obsidian plugin that lets the [Verbex](https://github.com/everydaymind) AI agent **write, check and explain Templater templates**. It never runs a template.

It is a small provider for the agentinterop protocol (v1). It has no commands, no editor features and no network access.

## Requirements

- **Verbex 0.2.0 or later** (the first Verbex release that hosts Bridges; it advertises `host-capabilities-v1`). Without it the Bridge offers nothing and shows one notice per session when an older Verbex is enabled: "Verbex Templater Bridge needs a newer Verbex."
- **Templater** (`templater-obsidian`) enabled. While it is off, Verbex does not use the guide and the tools are hidden. The checks and the `tp.*` functions follow Templater 2.27.0.

## What it adds to Verbex

- `check_template` (read-only): reads a template, a draft or every template in a folder and lists problems with line numbers: tags that are not closed, code errors, `tp.*` functions that do not exist, missing `await`, properties that would not start on the first line, file names that cannot be used. It also lists what the template would do (questions, renames, moves, network requests, changes to notes) and the values its date and file-name expressions give now. Given the answers to the template's questions, it also gives the values and the note name that follow from them.
- `templater_overview` (read-only): the template folder and the templates in it, the user script functions, whether Templater runs by itself on new notes, and the folder rules.
- The **Obsidian Templater Guide** Skill (English and Korean): what to do for each kind of request, the tags, the `tp.*` functions, template examples and how you run a template in Obsidian.

## What it does not do

- It never runs Templater, `tp.*` code, user scripts or any template. The check reads the code; it is not a guarantee that a template is safe.
- It never changes files. The agent saves templates and notes through Verbex's normal file-write approval.
- `templater_overview` reads settings and file names, not note contents. System commands are listed by name only.
- Creating a note by running a template is done by you in Obsidian.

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

The Skill data in `src/provider/agent-assets.generated.json` is generated from `agent-skills/` by the Verbex generator (`npx tsx scripts/plugin-skills.ts generate|check <this repository>` from the Verbex repository). The copies of the `host-capabilities-v1` and `saved-note-hint-v1` contracts in `contracts/` are owned by Verbex and compared with their manifests by `npm test`.

## License

MIT. The bundle contains [acorn](https://github.com/acornjs/acorn) (MIT); see `THIRD-PARTY-NOTICES.md`.
