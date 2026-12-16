---
name: Obsidian Templater Guide
description: Helps write Templater templates and tp.* syntax. It only explains and drafts; it cannot run templates.
trigger_keywords: [templater, tp., dynamic note template, Templater template, templater script, template automation, daily note template]
applies_to: [markdown]
required-plugins: [verbex-templater-bridge, templater-obsidian]
---

Apply this skill when the user asks about writing Templater templates, `tp.*` syntax, dynamic note creation, or automation workflows.

## What the agent can and cannot do

- This guide only teaches Templater and helps you draft template text. The agent has no tool that runs Templater, `tp.*` code, user scripts or a template. Never claim that a template was run, applied or tested.
- Creating a note from a template is done by the person in Obsidian: the Templater command "Create new note from template" or "Insert template", or a folder template with "Trigger on new file creation".
- The agent can write a template file, or a plain Markdown note with the values already filled in, as ordinary file writing that the person approves in Verbex. A template file keeps its `<% %>` code as text until the person applies it with Templater.
- If the person wants the dynamic parts filled in now, write the final values into a plain Markdown note instead of a template, and say which values you chose (for example the date).
- Templater's own settings (template folder, folder templates) are not readable from here. Ask the person, or give setup steps for them to follow.

## Templater overview

Templater is a JavaScript-based template engine plugin. It inserts dynamic values with the `<% ... %>` syntax and automates user input prompts, file operations, running external commands, and more.

## Syntax types

| Syntax | Use | Example |
|------|------|------|
| `<% expression %>` | Output a value | `<% tp.date.now("YYYY-MM-DD") %>` |
| `<%* code %>` | Execute only (no output) | `<%* await tp.file.move("/Archive/" + tp.file.title) %>` |
| `<% "string" %>` | Output a literal | `<% "Hello" %>` |

## Main modules

### `tp.date` — dates

| Function | Description | Example result |
|------|------|----------|
| `tp.date.now("YYYY-MM-DD")` | Today's date | `2026-06-18` |
| `tp.date.now("HH:mm")` | Current time | `14:30` |
| `tp.date.now("dddd", 1)` | Weekday N days from now | `Thursday` |
| `tp.date.yesterday("YYYY-MM-DD")` | Yesterday | `2026-06-17` |
| `tp.date.tomorrow("YYYY-MM-DD")` | Tomorrow | `2026-06-19` |

Uses moment.js format tokens: `YYYY` (year), `MM` (month), `DD` (day), `HH` (hour), `mm` (minute), `ddd` (abbreviated weekday).

### `tp.file` — files

| Function/property | Description |
|----------|------|
| `tp.file.title` | Current file name (without the extension) |
| `tp.file.folder()` | Current folder path |
| `tp.file.path(true)` | Vault-relative path |
| `tp.file.creation_date("YYYY-MM-DD")` | File creation date |
| `tp.file.last_modified_date("YYYY-MM-DD")` | Last modified date |
| `await tp.file.move("path/file-name")` | Move the file |
| `await tp.file.rename("new-name")` | Rename the file |
| `await tp.file.create_new("content", "file-name", true, "folder")` | Create a new file |

`tp.file.path()` returns the OS absolute path, while `tp.file.path(true)` returns the vault-relative path.

### `tp.system` — user input

| Function | Description | Example |
|------|------|------|
| `await tp.system.prompt("message")` | Text input | Enter a title or owner |
| `await tp.system.suggester(["Option A","Option B"], ["Value A","Value B"])` | Pick from a list | Choose a status or priority |
| `await tp.system.clipboard()` | Get the clipboard contents | Paste a URL |

### `tp.frontmatter` — frontmatter access

```javascript
<% tp.frontmatter.status %>        // value of the current file's 'status' property
<% tp.frontmatter.tags?.join(", ") %>  // tag array as a string
```

### `tp.obsidian` — Obsidian module access

Use `tp.obsidian` to access the exports (classes and functions) of the Obsidian module. Access the vault or the app instance through the global `app`.

```javascript
<%* new tp.obsidian.Notice("Done!") %>
<%* const files = app.vault.getMarkdownFiles() %>
<%* const file = app.vault.getFileByPath("folder/file.md") %>
```

## Template examples

### Daily note template

```markdown
---
date: <% tp.date.now("YYYY-MM-DD") %>
day: <% tp.date.now("dddd") %>
tags: [daily-note]
---

# <% tp.date.now("YYYY-MM-DD (ddd)") %>

## Today's goals
- 

## Meetings and appointments
- 

## Notes

---
**Yesterday**: [[<% tp.date.yesterday("YYYY-MM-DD") %>]]  
**Tomorrow**: [[<% tp.date.tomorrow("YYYY-MM-DD") %>]]
```

### Project note template

The `-%>` removes the newline after the execution block so the rendered note starts with `---` for frontmatter.

```markdown
<%*
const title = await tp.system.prompt("Project name");
const status = await tp.system.suggester(
  ["Not started", "In progress", "Done", "On hold"],
  ["Not started", "In progress", "Done", "On hold"]
);
await tp.file.rename(title);
-%>
---
title: <% title %>
status: <% status %>
created: <% tp.date.now("YYYY-MM-DD") %>
tags: [project]
---

# <% title %>

## Purpose


## Scope


## Schedule

| Phase | Start | End | Status |
|------|------|------|------|
|      |      |      |      |
```

## Setup guidelines

- **Template folder**: In the Templater settings, set a dedicated folder for templates (for example `_Templates`).
- **Trigger on new file creation**: Set up automatic application of a default template per folder.
- **User scripts**: You can call external JS functions in the form `tp.user.function_name()`.

## Cautions

- Always use functions that need `await` inside a `<%* ... %>` block.
- Calling `move` or `rename` on a file that does not exist causes an error.
- A template file placed outside the Template folder is excluded from the templates that can be applied.

## Response format

When you provide a Templater template, always wrap it in a `<verbex_block>` tag and provide complete Markdown that includes both the frontmatter and the body. When modifying an existing file or writing a new template file, set the `filename` attribute:

`_Templates` is an example; use the template folder configured by the person in Templater. The `-%>` removes the newline after the execution block so the rendered note starts with `---` for frontmatter.

<verbex_block filename="_Templates/template-name.md" language="markdown">
<%* /* initialization code (if needed) */ -%>
---
property: <% expression %>
---

# Title

Body content, including dynamic values such as <% tp.date.now("YYYY-MM-DD") %>
</verbex_block>
