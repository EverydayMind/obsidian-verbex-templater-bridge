# saved-note-hint-v1

Verbex가 관리하는 저장 노트 검사 안내 계약이다.

## 광고와 descriptor

호스트는 `contracts`에 `saved-note-hint-v1`을 광고한다. provider는 광고가 있을 때만 `path`를 필수 문자열 인자로 받는 `read` 효과 도구의 `_meta`에 `dev.agentinterop/savedNoteTriggers`를 넣는다. 값은 중복 없는 문자열 1~8개이며 각각 2~32 UTF-16 코드 단위이고 제어 문자가 없어야 한다. 이 값은 descriptor의 일부이며 승인 digest에 묶인다.

## 호스트 동작

모델이 로컬 쓰기 도구로 Markdown 노트를 저장한 뒤(적용 완료, 부분 적용 제외), 저장된 글에 trigger가 대소문자 그대로 포함되고 검사 도구가 이번 요청에 노출된 승인·활성 도구이면 호스트가 그 쓰기 도구 결과 끝에 사실 한 줄을 붙인다. 해당 도구가 여럿이면 provider id 순, 같은 provider 안에서는 도구 이름 순으로 첫 하나만 가리킨다.

- 한국어: `[하네스 사실] 저장한 노트에 <provider 이름> 검사 대상 문법이 있습니다. 저장된 노트는 아직 검사되지 않았습니다. <도구>({"path":"<경로>"})로 검사할 수 있습니다.`
- 영어: `[Harness fact] The saved note contains syntax that <provider name> checks. The saved note has not been checked yet. You can check it with <tool>({"path":"<path>"}).`

저장된 글은 provider에 넘기지 않으며 호스트 안에서 부분 문자열만 비교한다. 호스트는 검사 도구를 대신 부르지 않고, 최종 답·다른 도구 결과를 바꾸지 않는다. 사람의 적용(Apply)·대용량 변환·AI 비공개 경로에는 붙이지 않는다.

## 호환성

구버전 호스트는 이 계약을 광고하지 않으므로 provider는 키를 보내지 않는다. 키를 보내면 구버전의 엄격한 `_meta` 허용 목록에 걸려 descriptor 전체가 거부된다.
