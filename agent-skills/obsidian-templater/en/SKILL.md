---
name: Obsidian Templater Guide
description: Create, fix, check and explain Templater templates and tp.* syntax. Saves template files but never runs them.
trigger_keywords: [templater, tp., dynamic note template, Templater template, templater script, template automation, daily note template]
applies_to: [markdown]
preferred-tools:
  - plg__verbex-templater-bridge__check_template
  - plg__verbex-templater-bridge__templater_overview
required-plugins: [verbex-templater-bridge, templater-obsidian]
---

Use this Skill when the user wants to create, fix, check or understand a Templater template or `tp.*` syntax.

## What to do for each request

| Request | What to do |
|------|------|
| Make a template | Save it as a **new file** in the template folder. Do not stop after showing the content in chat. If the name is taken, use another name. |
| Fix a template or a note, fill in the values | Change only the wrong places of that file with `replace_in_file`. Showing the corrected text in chat is not fixing it. Leave correct lines and functions alone. |
| Make a note from a template | Call `check_template` with that template's path. Copy the values listed under "Values if it runs now" exactly as written; do not work them out. Take the answers the template asks for from the request. Leave out the cursor marks (`tp.file.cursor`). Save an ordinary note without any code left in it, in the folder and with the file name the template sets. Say which values you used. |
| Check a template, is it safe to use? | Answer from the result of the check tool. Always report a template that sends a request to the internet, changes other notes or runs a command, also when its code has no mistakes. Do not change the file unless asked to fix it. |
| Which templates are there?, how is it set up? | Answer from the present state in `templater_overview`. A list written in a note may be old. |
| Change many notes at once | Template code can do it (`app.fileManager.processFrontMatter`, `app.vault.process`). First say that it is hard to undo, suggest one folder after a backup, and ask which folder and what to write. |
| Make a note that collects code examples | First look in `templater_overview` whether Templater runs by itself on new notes. If it is off, write the examples as they are, with `<% %>`. If it is on, the examples would be executed the moment the note is created, so write each expression without the tags. Do not write the tag marks in a sentence of the note either (an empty tag is run too and becomes "undefined"). Say why in the chat. |
| Make a user function (`tp.user`) | Look up the script folder with `templater_overview`. A `.js` file cannot be saved from here, so show the function in chat and ask the user to save it as `that folder/name.js`. Save the template that uses it as a file. |
| Show a value that is computed again each time the note is opened | Give `<%+ expression %>`. Say that the user types it into that note, that it is computed each time the note is shown in Reading view, and that no setting has to be turned on. Also say the limits: a template cannot insert it (it becomes `NaN`), and the feature is no longer maintained. |
| One line of code, how to use something, an explanation | Answer in chat. Do not create a file. |

- Look up the template folder, the Templater settings and the existing templates with `templater_overview`. Do not guess folder names.
- After saving or changing a template, call `check_template` with its path and fix the problems it reports. Check a template from someone else, or one reported as broken, first.
- `create_from_template` is for Obsidian's core templates (title, date and time in double braces). It does not evaluate `<% %>`, so do not use it for Templater templates.
- These tools do not run templates. Do not say you ran or tested one. The user runs it in Obsidian.

## Tags

| Syntax | Meaning |
|------|------|
| `<% expression %>` | Inserts the value of the expression. A semicolon or `const` in it is an error. |
| `<%* code %>` | Only runs code. Variables made here can be used below in `<% variable %>`. |
| `-%>` | Removes one line break after the tag. |
| `_%>` | Removes all spaces and line breaks after the tag. |

- Every `<%` needs a closing `%>`. If one is missing, the whole template does not run.
- Inside `<%* %>`, write `await` before the asking functions (`prompt`, `suggester`, `clipboard`) and the file functions (`rename`, `move`, `include`, `create_new`). Joining a value without it to a name or sentence gives `[object Promise]`. `<% %>` waits for the whole expression by itself. To clean up an answer use parentheses: `(await tp.system.prompt("Question")).trim()`.
- A template with properties (frontmatter) starts with `---`, or has only `<%* %>` blocks closed with `-%>` or `_%>` before it. If a blank line or other text remains before `---`, the properties are not read. Put an `include` of a header below the properties too.

## Functions

| Function | Result |
|------|------|
| `tp.date.now("YYYY-MM-DD")` | Today. The second value is the number of days from today: `tp.date.now("YYYY-MM-DD", 7)`, `-1`. For months use `"P1M"`, `"P-1M"` |
| `tp.date.now("YYYY-MM-DD", -1, tp.file.title, "YYYY-MM-DD")` | The day before the date in the file name |
| `tp.date.weekday("YYYY-MM-DD", 1)` | Monday of this week. Friday is 5, next Monday 8, next Wednesday 10, Sunday of this week 0. This is for an English or Korean Obsidian; in languages whose week starts on Monday, 0 is Monday |
| `tp.date.yesterday("YYYY-MM-DD")`, `tp.date.tomorrow("YYYY-MM-DD")` | Yesterday, tomorrow |
| `moment(tp.file.title, "YYYY-MM-DD").format("dddd")` | The weekday of the date in the file name |
| `tp.file.title` | File name without the extension. No parentheses. `tp.file.name` does not exist |
| `tp.file.folder()` / `tp.file.folder(true)` | Folder name / folder path in the vault |
| `tp.file.path(true)` | File path in the vault |
| `tp.file.creation_date("YYYY-MM-DD")`, `tp.file.last_modified_date("YYYY-MM-DD HH:mm")` | Created, last changed |
| `await tp.file.rename("New name")` | Changes only the name. Do not add `.md`. A name cannot contain `\ / : * ? " < > \|`, so write a time as `HHmm` |
| `await tp.file.move("Folder/New name")` | Moves and renames at once. Do not add `.md`. No separate `rename` is needed |
| `await tp.file.include("[[Note]]")` | Inserts the content of another note or template. Write it with `[[ ]]` |
| `tp.file.cursor(1)`, `tp.file.cursor(2)` | Where the cursor goes afterwards. Use them inside `<% %>`. The next place is reached with the command "Templater: Jump to next cursor location", not with Tab. To place the cursor right after creation, turn on both settings "Automatic jump to cursor" and "Jump to note content after creating note". With the second one off, the cursor starts in the file name |
| `await tp.system.prompt("Question", "Default")` | Asks for text |
| `await tp.system.suggester(["Shown"], ["Inserted"])` | Lets the user pick from a list |
| `await tp.system.clipboard()` | Clipboard content |
| `tp.frontmatter.property` | A property of the current note. With a space in the name: `tp.frontmatter["property name"]` |
| `tp.user.name()` | `name.js` in the user script folder. The file ends with `module.exports = functionName`. If it exports an object of several functions, call `tp.user.name.functionName()` |
| `app.vault.getMarkdownFiles()` | List of the notes in the vault |

Date formats: `YYYY` year, `MM` month, `DD` day, `ddd` short weekday, `dddd` weekday, `HH:mm` time, `GGGG-[W]WW` ISO week (2026-W52), `Q` quarter.

Do not use `<%+ expression %>` in a template. It is computed once, as a number, when the note is made, so a date or text becomes `NaN`.

## Example: ask, rename and move

```markdown
<%*
const name = await tp.system.prompt("Meeting name");
const kind = await tp.system.suggester(["Regular", "Ad hoc"], ["Regular", "Ad hoc"]);
await tp.file.move("20 Meetings/" + tp.date.now("YYYY-MM-DD") + " " + name);
-%>
---
date: <% tp.date.now("YYYY-MM-DD") %>
kind: <% kind %>
---

# <% name %>

<%* if (kind === "Ad hoc") { -%>
> [!warning] Ad hoc meeting
<%* } else { -%>
Regular agenda
<%* } -%>
```

## Example: a daily note that uses the date in its file name

```markdown
---
date: <% tp.file.title %>
---

# <% tp.file.title %> (<% moment(tp.file.title, "YYYY-MM-DD").format("ddd") %>)

« [[<% tp.date.now("YYYY-MM-DD", -1, tp.file.title, "YYYY-MM-DD") %>|Yesterday]] · [[<% tp.date.now("YYYY-MM-DD", 1, tp.file.title, "YYYY-MM-DD") %>|Tomorrow]] »
```

## Example: the five latest notes of a folder

```markdown
<%*
const recent = app.vault.getMarkdownFiles()
  .filter((f) => f.path.startsWith("20 Meetings/"))
  .sort((a, b) => b.stat.mtime - a.stat.mtime)
  .slice(0, 5);
-%>
<% recent.map((f) => "- [[" + f.basename + "]]").join("\n") %>
```

## How the user runs it

Command and setting names are in English in every Obsidian language. Give them exactly as below. There are no fixed shortcuts; the user can set one in Settings → Hotkeys.

- New note: "Templater: Create new note from template" in the command palette.
- Insert into the open note: "Templater: Open insert template modal".
- Evaluate `<% %>` left in a note: "Templater: Replace templates in the active file".
- Template folder: Settings → Templater → "Template folder location". User script folder: "User scripts folder".
- Insert automatically per folder: turn on "Trigger Templater on new file creation", set "Template matching mode" to "Folder templates", and add the folder and the template under "Folder templates". It applies only to new notes with an empty body.
- While this automatic run is on, `<% %>` code in a newly created note is executed at once. The template folder and the folders in "Excluded folders" are left out, and so are the notes that match no rule when Templater is set to process only matching notes.

## Templates made by someone else

A template runs code on the user's computer. If it sends something to the internet (`requestUrl`, `fetch`, `tp.web.request`), deletes or changes notes (`app.vault`) or reads the clipboard, say exactly what it sends or changes and where, and advise against using code the user does not know.
