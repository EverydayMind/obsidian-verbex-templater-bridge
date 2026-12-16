---
name: Obsidian Templater 사용법
description: Templater 템플릿과 tp.* 구문 작성을 돕습니다. 설명과 초안만 제공하며 템플릿을 실행할 수는 없습니다.
trigger_keywords: [templater, 템플레이터, tp., 동적 노트 템플릿, Templater template]
applies_to: [markdown]
required-plugins: [verbex-templater-bridge, templater-obsidian]
---

사용자가 Templater 템플릿 작성, `tp.*` 구문, 동적 노트 생성, 또는 자동화 워크플로에 관해 질문할 때 이 스킬을 적용하십시오.

## 에이전트가 할 수 있는 일과 없는 일

- 이 안내는 Templater 사용법을 알려 주고 템플릿 초안을 쓰는 데만 쓰입니다. 에이전트에게는 Templater, `tp.*` 코드, 사용자 스크립트, 템플릿을 실행하는 도구가 없습니다. 템플릿을 실행했다, 적용했다, 시험했다고 말하지 마십시오.
- 템플릿으로 노트를 만드는 일은 사용자가 Obsidian에서 합니다. Templater 명령 "템플릿에서 새 노트 만들기"·"템플릿 삽입"이나, "Trigger on new file creation"을 켠 폴더 템플릿을 씁니다.
- 에이전트는 템플릿 파일, 또는 값을 미리 채운 일반 Markdown 노트를 Verbex에서 사용자가 승인하는 일반 파일 쓰기로 만들 수 있습니다. 템플릿 파일의 `<% %>` 코드는 사용자가 Templater로 적용하기 전까지 글자 그대로 남습니다.
- 동적 부분을 지금 채워 달라고 하면 템플릿이 아니라 일반 Markdown 노트에 최종 값을 써 넣고, 어떤 값을 골랐는지(예: 날짜) 말하십시오.
- Templater 자체 설정(템플릿 폴더, 폴더별 템플릿)은 여기서 읽을 수 없습니다. 사용자에게 묻거나 따라 할 설정 순서를 알려 주십시오.

## Templater 개요

Templater는 JavaScript 기반의 템플릿 엔진 플러그인입니다. `<% ... %>` 구문으로 동적 값을 삽입하고, 사용자 입력 프롬프트·파일 조작·외부 명령 실행 등을 자동화합니다.

## 구문 유형

| 구문 | 용도 | 예시 |
|------|------|------|
| `<% 표현식 %>` | 값 출력 | `<% tp.date.now("YYYY-MM-DD") %>` |
| `<%* 코드 %>` | 실행만 (출력 없음) | `<%* await tp.file.move("/Archive/" + tp.file.title) %>` |
| `<% "문자열" %>` | 리터럴 출력 | `<% "안녕하세요" %>` |

## 주요 모듈

### `tp.date` — 날짜

| 함수 | 설명 | 예시 결과 |
|------|------|----------|
| `tp.date.now("YYYY-MM-DD")` | 오늘 날짜 | `2026-06-18` |
| `tp.date.now("HH:mm")` | 현재 시각 | `14:30` |
| `tp.date.now("dddd", 1)` | N일 후 요일 | `목요일` |
| `tp.date.yesterday("YYYY-MM-DD")` | 어제 | `2026-06-17` |
| `tp.date.tomorrow("YYYY-MM-DD")` | 내일 | `2026-06-19` |

moment.js 포맷 토큰 사용: `YYYY`(연), `MM`(월), `DD`(일), `HH`(시), `mm`(분), `ddd`(요일 약어).

### `tp.file` — 파일

| 함수/속성 | 설명 |
|----------|------|
| `tp.file.title` | 현재 파일명 (확장자 제외) |
| `tp.file.folder()` | 현재 폴더 경로 |
| `tp.file.path(true)` | 볼트 상대 경로 |
| `tp.file.creation_date("YYYY-MM-DD")` | 파일 생성 날짜 |
| `tp.file.last_modified_date("YYYY-MM-DD")` | 최종 수정 날짜 |
| `await tp.file.move("경로/파일명")` | 파일 이동 |
| `await tp.file.rename("새이름")` | 파일 이름 변경 |
| `await tp.file.create_new("내용", "파일명", true, "폴더")` | 새 파일 생성 |

`tp.file.path()`는 OS 절대 경로를 반환하고, `tp.file.path(true)`는 볼트 상대 경로를 반환합니다.

### `tp.system` — 사용자 입력

| 함수 | 설명 | 예시 |
|------|------|------|
| `await tp.system.prompt("메시지")` | 텍스트 입력 | 제목, 담당자 입력 |
| `await tp.system.suggester(["옵션A","옵션B"], ["값A","값B"])` | 목록 선택 | 상태·우선순위 선택 |
| `await tp.system.clipboard()` | 클립보드 내용 가져오기 | URL 붙여넣기 |

### `tp.frontmatter` — 프론트매터 접근

```javascript
<% tp.frontmatter.상태 %>        // 현재 파일의 '상태' 속성값
<% tp.frontmatter.tags?.join(", ") %>  // 태그 배열을 문자열로
```

### `tp.obsidian` — Obsidian 모듈 접근

`tp.obsidian`은 Obsidian 모듈의 export(클래스·함수)에 접근할 때 사용합니다. 볼트나 앱 인스턴스는 전역 `app`으로 접근합니다.

```javascript
<%* new tp.obsidian.Notice("완료!") %>
<%* const files = app.vault.getMarkdownFiles() %>
<%* const file = app.vault.getFileByPath("폴더/파일.md") %>
```

## 템플릿 예시

### 일일 노트 템플릿

```markdown
---
date: <% tp.date.now("YYYY-MM-DD") %>
day: <% tp.date.now("dddd") %>
tags: [일일노트]
---

# <% tp.date.now("YYYY년 MM월 DD일 (ddd)") %>

## 오늘의 목표
- 

## 회의·약속
- 

## 메모

---
**어제**: [[<% tp.date.yesterday("YYYY-MM-DD") %>]]  
**내일**: [[<% tp.date.tomorrow("YYYY-MM-DD") %>]]
```

### 프로젝트 노트 템플릿

실행 블록 뒤의 `-%>`가 줄바꿈을 제거하여 실행 결과가 프론트매터의 `---`로 시작합니다.

```markdown
<%*
const title = await tp.system.prompt("프로젝트명");
const status = await tp.system.suggester(
  ["시작 전", "진행중", "완료", "보류"],
  ["시작 전", "진행중", "완료", "보류"]
);
await tp.file.rename(title);
-%>
---
title: <% title %>
status: <% status %>
created: <% tp.date.now("YYYY-MM-DD") %>
tags: [프로젝트]
---

# <% title %>

## 목적


## 범위


## 일정

| 단계 | 시작 | 완료 | 상태 |
|------|------|------|------|
|      |      |      |      |
```

## 설정 지침

- **Template folder**: Templater 설정에서 템플릿 전용 폴더(예: `_Templates`)를 지정하십시오.
- **Trigger on new file creation**: 폴더별 기본 템플릿 자동 적용을 설정하십시오.
- **User scripts**: `tp.user.함수명()` 형태로 외부 JS 함수를 호출할 수 있습니다.

## 주의 사항

- `await`가 필요한 함수는 반드시 `<%* ... %>` 블록 안에서 사용하십시오.
- 존재하지 않는 파일에 `move`·`rename`을 호출하면 오류가 발생합니다.
- 템플릿 자체 파일을 Template folder 밖에 두면 적용 대상에서 제외됩니다.

## 응답 형식

Templater 템플릿을 제공할 때는 반드시 `<verbex_block>` 태그로 감싸서 프론트매터와 본문을 모두 포함한 완성된 마크다운으로 제공하십시오. 기존 파일을 수정하거나 새 템플릿 파일을 작성할 때는 `filename` 속성을 지정하십시오:

`_Templates`는 예시이며 사용자가 Templater에서 설정한 템플릿 폴더를 사용하십시오. 실행 블록 뒤의 `-%>`가 줄바꿈을 제거하여 실행 결과가 프론트매터의 `---`로 시작합니다.

<verbex_block filename="_Templates/템플릿명.md" language="markdown">
<%* /* 초기화 코드 (필요 시) */ -%>
---
속성: <% 표현식 %>
---

# 제목

본문 내용 및 <% tp.date.now("YYYY-MM-DD") %> 등 동적 값 포함
</verbex_block>
