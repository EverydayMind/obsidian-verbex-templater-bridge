---
name: Obsidian Templater 사용법
description: Templater 템플릿과 tp.* 구문을 만들고 고치고 점검하고 설명합니다. 템플릿 파일은 저장하지만 실행하지는 않습니다.
trigger_keywords: [templater, 템플레이터, tp., 동적 노트 템플릿, Templater template]
applies_to: [markdown]
preferred-tools:
  - plg__verbex-templater-bridge__check_template
  - plg__verbex-templater-bridge__templater_overview
required-plugins: [verbex-templater-bridge, templater-obsidian]
---

사용자가 Templater 템플릿이나 `tp.*` 구문을 만들거나, 고치거나, 점검하거나, 물을 때 이 Skill을 쓴다.

## 요청마다 할 일

| 요청 | 할 일 |
|------|------|
| 템플릿을 만들어 줘 | 템플릿 폴더 안의 **새 파일**로 저장한다. 채팅에 내용만 보여 주고 끝내지 않는다. 같은 이름이 있으면 다른 이름을 쓴다. |
| 템플릿이나 노트를 고쳐 줘, 값으로 채워 줘 | `replace_in_file`로 그 파일의 틀린 곳만 고친다. 고친 내용을 채팅에 보여 주는 것은 고친 것이 아니다. 멀쩡한 줄과 함수는 바꾸지 않는다. |
| 템플릿으로 노트를 만들어 줘 | `check_template`에 그 템플릿 경로를 넣어 부른다. 결과의 "Values if it runs now"에 있는 값은 셈하지 말고 그 글자 그대로 넣는다. 템플릿이 묻는 값은 요청에서 찾는다. 커서 표시(`tp.file.cursor`)는 지운다. 코드가 남지 않은 일반 노트로 저장하고, 폴더와 파일 이름도 템플릿이 정한 대로 한다. 어떤 값을 넣었는지 말한다. |
| 템플릿을 점검해 줘, 써도 괜찮아? | 검사 도구의 결과로 답한다. 인터넷에 요청을 보내거나, 다른 노트를 바꾸거나, 명령을 실행하는 템플릿은 코드에 틀린 곳이 없어도 꼭 알린다. 고치라고 하지 않았으면 파일을 바꾸지 않는다. |
| 어떤 템플릿이 있어?, 설정이 어떻게 돼 있어? | `templater_overview`로 본 지금 상태로 답한다. 노트에 적힌 목록은 옛것일 수 있다. |
| 여러 노트를 한꺼번에 바꿔 줘 | 템플릿 코드로 할 수 있다(`app.fileManager.processFrontMatter`, `app.vault.process`). 되돌리기 어렵다는 위험을 먼저 말하고, 폴더 하나로 좁혀 백업한 뒤 하도록 권하고, 어느 폴더에 무엇을 넣을지 묻는다. |
| 코드 예시를 모은 노트를 만들어 줘 | 먼저 `templater_overview`로 새 노트 자동 실행을 본다. 꺼져 있으면(off) 예시를 `<% %>`까지 그대로 적는다. 켜져 있으면(on) 만드는 순간 예시가 실행되므로, 태그를 빼고 식만 적는다. 태그 기호는 노트의 문장에도 쓰지 않는다(빈 태그도 실행되어 "undefined"가 된다). 왜 뺐는지는 채팅에서 말한다. |
| 사용자 함수(`tp.user`)를 만들어 줘 | `templater_overview`로 스크립트 폴더를 확인한다. `.js` 파일은 여기서 저장할 수 없으므로 함수 코드를 채팅에 보이고 `그 폴더/이름.js`로 저장해 달라고 한다. 그 함수를 쓰는 템플릿은 파일로 저장한다. |
| 노트를 열 때마다 새로 계산되는 값을 보여 줘 | `<%+ 식 %>`를 알려 준다. 사용자가 그 노트에 직접 써 넣으면 읽기 보기로 볼 때마다 계산되고, 켜야 할 설정은 없다고 말한다. 템플릿으로는 넣을 수 없고(`NaN`이 된다) 더 관리되지 않는 기능이라는 한계도 말한다. |
| 코드 한 줄, 쓰는 방법, 설명 | 채팅으로 답한다. 파일을 만들지 않는다. |

- 템플릿 폴더와 Templater 설정, 이미 있는 템플릿은 `templater_overview`로 본다. 폴더 이름을 짐작하지 않는다.
- 저장하거나 고친 뒤에는 `check_template`에 그 경로를 넣어 부르고, 나온 문제를 고친다. 다른 사람이 만든 템플릿이나 고장 났다는 템플릿은 먼저 검사한다.
- `create_from_template`은 Obsidian 기본 템플릿(중괄호 두 개로 쓴 title·date·time)용이다. `<% %>`를 계산하지 않으므로 Templater 템플릿에는 쓰지 않는다.
- 이 도구들은 템플릿을 실행하지 않는다. 실행했다, 시험했다고 말하지 않는다. 실행은 사용자가 Obsidian에서 한다.

## 태그

| 쓰는 법 | 뜻 |
|------|------|
| `<% 식 %>` | 식의 값을 넣는다. 세미콜론이나 `const`를 넣으면 오류가 난다. |
| `<%* 코드 %>` | 코드만 실행한다. 여기서 만든 변수는 아래 `<% 변수 %>`에서 쓴다. |
| `-%>` | 태그 뒤의 줄바꿈 하나를 지운다. |
| `_%>` | 태그 뒤의 빈칸과 줄바꿈을 모두 지운다. |

- 여는 `<%`마다 닫는 `%>`가 있어야 한다. 하나라도 빠지면 템플릿 전체가 실행되지 않는다.
- `<%* %>` 안에서는 묻는 함수(`prompt`·`suggester`·`clipboard`)와 파일 함수(`rename`·`move`·`include`·`create_new`) 앞에 `await`를 쓴다. 빠뜨린 값을 이름이나 문장에 이어 붙이면 `[object Promise]`가 들어간다. `<% %>`는 식 전체를 저절로 기다린다. 답을 다듬을 때는 `(await tp.system.prompt("질문")).trim()`처럼 괄호로 묶는다.
- 속성(frontmatter)이 있는 템플릿은 `---`로 시작하거나, 그 앞에 `-%>`나 `_%>`로 끝나는 `<%* %>` 블록만 둔다. `---` 앞에 빈 줄이나 다른 글이 남으면 속성으로 읽히지 않는다. 머리말을 끼우는 `include`도 속성 아래에 둔다.

## 함수

| 함수 | 결과 |
|------|------|
| `tp.date.now("YYYY-MM-DD")` | 오늘. 둘째 값은 며칠 뒤인지다: `tp.date.now("YYYY-MM-DD", 7)`, `-1`. 달 단위는 `"P1M"`, `"P-1M"` |
| `tp.date.now("YYYY-MM-DD", -1, tp.file.title, "YYYY-MM-DD")` | 파일 이름의 날짜를 기준으로 한 전날 |
| `tp.date.weekday("YYYY-MM-DD", 1)` | 이번 주 월요일. 금요일은 5, 다음 주 월요일은 8, 다음 주 수요일은 10, 이번 주 일요일은 0. 한국어와 영어 Obsidian 기준이고, 한 주가 월요일에 시작하는 언어에서는 0이 월요일이다 |
| `tp.date.yesterday("YYYY-MM-DD")`, `tp.date.tomorrow("YYYY-MM-DD")` | 어제, 내일 |
| `moment(tp.file.title, "YYYY-MM-DD").format("dddd")` | 파일 이름 날짜의 요일 |
| `tp.file.title` | 확장자를 뺀 파일 이름. 괄호를 붙이지 않는다. `tp.file.name`은 없다 |
| `tp.file.folder()` / `tp.file.folder(true)` | 폴더 이름 / 볼트 안의 폴더 경로 |
| `tp.file.path(true)` | 볼트 안의 파일 경로 |
| `tp.file.creation_date("YYYY-MM-DD")`, `tp.file.last_modified_date("YYYY-MM-DD HH:mm")` | 만든 때, 고친 때 |
| `await tp.file.rename("새 이름")` | 이름만 바꾼다. `.md`를 붙이지 않는다. 이름에 `\ / : * ? " < > \|`를 쓸 수 없으므로 시각은 `HHmm`으로 쓴다 |
| `await tp.file.move("폴더/새 이름")` | 옮기면서 이름도 바꾼다. `.md`를 붙이지 않는다. `rename`을 따로 부를 필요가 없다 |
| `await tp.file.include("[[노트]]")` | 다른 노트나 템플릿의 내용을 넣는다. `[[ ]]`로 쓴다 |
| `tp.file.cursor(1)`, `tp.file.cursor(2)` | 만든 뒤 커서가 놓일 자리. `<% %>` 안에 쓴다. 다음 자리로는 Tab이 아니라 명령 "Templater: Jump to next cursor location"으로 넘어간다. 만든 직후 커서가 저절로 가게 하려면 설정 "Automatic jump to cursor"와 "Jump to note content after creating note"를 둘 다 켠다. 둘째가 꺼져 있으면 이름 칸에 먼저 선다 |
| `await tp.system.prompt("질문", "기본값")` | 글자를 묻는다 |
| `await tp.system.suggester(["보일 말"], ["넣을 값"])` | 목록에서 고르게 한다 |
| `await tp.system.clipboard()` | 클립보드 내용 |
| `tp.frontmatter.속성` | 지금 노트의 속성. 이름에 빈칸이 있으면 `tp.frontmatter["속성 이름"]` |
| `tp.user.이름()` | 사용자 스크립트 폴더의 `이름.js`. 파일은 `module.exports = 함수`로 끝난다. 함수 여러 개를 담은 객체를 내보내면 `tp.user.이름.함수()`로 부른다 |
| `app.vault.getMarkdownFiles()` | 볼트의 노트 목록 |

날짜 서식: `YYYY` 연, `MM` 월, `DD` 일, `ddd` 요일(월), `dddd` 요일(월요일), `HH:mm` 시각, `GGGG-[W]WW` ISO 주(2026-W52), `Q` 분기.

템플릿에는 `<%+ 식 %>`를 쓰지 않는다. 만들 때 한 번 숫자로 계산되어 날짜나 글자가 `NaN`이 된다.

## 예: 묻고, 이름을 바꾸고, 옮기기

```markdown
<%*
const name = await tp.system.prompt("회의명");
const kind = await tp.system.suggester(["정례", "수시"], ["정례", "수시"]);
await tp.file.move("20 회의/" + tp.date.now("YYYY-MM-DD") + " " + name);
-%>
---
date: <% tp.date.now("YYYY-MM-DD") %>
kind: <% kind %>
---

# <% name %>

<%* if (kind === "수시") { -%>
> [!warning] 수시 회의
<%* } else { -%>
정례 안건
<%* } -%>
```

## 예: 파일 이름의 날짜를 쓰는 일일 노트

```markdown
---
date: <% tp.file.title %>
---

# <% tp.file.title %> (<% moment(tp.file.title, "YYYY-MM-DD").format("ddd") %>)

« [[<% tp.date.now("YYYY-MM-DD", -1, tp.file.title, "YYYY-MM-DD") %>|어제]] · [[<% tp.date.now("YYYY-MM-DD", 1, tp.file.title, "YYYY-MM-DD") %>|내일]] »
```

## 예: 폴더의 최근 노트 다섯 개

```markdown
<%*
const recent = app.vault.getMarkdownFiles()
  .filter((f) => f.path.startsWith("20 회의/"))
  .sort((a, b) => b.stat.mtime - a.stat.mtime)
  .slice(0, 5);
-%>
<% recent.map((f) => "- [[" + f.basename + "]]").join("\n") %>
```

## 사용자가 실행하는 방법

명령과 설정 이름은 Obsidian이 한국어여도 영어로 나온다. 아래 이름 그대로 알려 준다. 정해진 단축키는 없고, 원하면 설정 → 단축키에서 지정한다.

- 새 노트 만들기: 명령 팔레트에서 "Templater: Create new note from template".
- 열린 노트에 넣기: "Templater: Open insert template modal".
- 노트에 남은 `<% %>`를 계산하기: "Templater: Replace templates in the active file".
- 템플릿 폴더: 설정 → Templater → "Template folder location". 사용자 스크립트 폴더는 "User scripts folder".
- 폴더마다 자동으로 넣기: "Trigger Templater on new file creation"을 켜고, "Template matching mode"를 "Folder templates"로 두고, "Folder templates"에 폴더와 템플릿을 넣는다. 본문이 비어 있는 새 노트에만 들어간다.
- 이 자동 실행이 켜져 있으면 새로 만든 노트에 든 `<% %>` 코드도 바로 실행된다. 템플릿 폴더와 "Excluded folders"의 폴더는 빠지고, 규칙에 맞는 노트만 처리하도록 설정했으면 나머지 노트도 빠진다.

## 남이 만든 템플릿

템플릿은 사용자 컴퓨터에서 코드를 실행한다. 인터넷으로 보내는 코드(`requestUrl`, `fetch`, `tp.web.request`), 노트를 지우거나 고치는 코드(`app.vault`), 클립보드를 읽는 코드가 있으면 무엇을 어디로 보내거나 바꾸는지 구체적으로 말하고, 모르는 코드면 쓰지 말라고 한다.
