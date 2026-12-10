# 유찬위키 작업 안내

마크다운 파일로 된 개인 위키와 그것을 보고 고치는 로컬 웹 앱이다. 사용자와는 한국어로 대화한다.

## 꼭 지킬 것

- 저장소가 공개다. `main` 에 push 하면 GitHub Pages(https://yuchan1203.github.io/YuchanWiki/)에 자동 배포된다. 개인 정보나 비밀값을 넣지 않는다.
- 커밋 메시지는 기존 로그처럼 한국어로 쓴다. 작업이 끝나면 묻지 않고 범위별로 나눠 커밋하되, 푸시는 사용자가 요청할 때만 한다.
- 위키 본문과 정리과제 항목은 사용자가 쓴 글이다. 요청 없이 고치지 않고, 오타나 오류는 알려 준다.
- 사용자가 앱에서 편집하는 중일 수 있다. 파일을 고치기 전에 지금 내용을 다시 읽는다.
- 위키에 볼드체(`**`)를 쓰지 않는다. 코드 안의 `**` 는 그대로 둔다.
- 정리과제 반영(「최신화」)은 `yuchan-wiki-update` 스킬(`.agents/skills/yuchan-wiki-update/SKILL.md`)을 따른다. 규칙 값은 `wiki/settings.json` 이 우선한다.

## 구조

```
wiki/
  toc.json        목차 (대분류 > 소분류 > 페이지 slug)
  pages/*.md      주제 페이지
  tasks/*.md      정리과제 (# N일차 + 키워드 글머리)
  images/         이미지
  links.json      자동 링크 별칭(aliases)과 제외(exclude)
  settings.json   최신화 규칙 값 (앱의 설정 화면에서 바꾼다)
  stats.md        날짜별 페이지·섹션·미작성·연결된 단어 수 (앱의 통계 화면)
app/
  server.js       로컬 서버 (127.0.0.1:4567, 파일 읽기와 저장)
  public/         화면 (app.js, style.css, index.html)
  export.js       읽기 전용 사이트를 site/ 로 내보낸다
  stats.js        수치를 세어 wiki/stats.md 에 기록한다 (최신화 마지막에 실행)
  launch.ps1      「유찬위키 실행.bat」이 부르는 실행 스크립트
```

## 페이지 형식

```markdown
---
title: 생명주기
icon: 3️⃣
---
# 섹션 제목

### `Awake()`

- 글머리, `코드`

[[유니티 물리]]
[[유니티 물리#섹션 제목|보이는 글자]]

:::todo 3D 정리과제 12일차
:::

:::note 💡
강조 상자
:::
```

- 파일 이름(slug)은 제목에서 `\/:*?"<>|` 를 `_` 로 바꾼 것이다. 링크는 `title` 이 아니라 slug 를 쓴다.
- 아이콘 번호는 목차의 소분류 안 순서다.
- `#` 섹션 제목을 바꾸거나 옮기면 `[[slug#섹션]]` 링크를 `wiki/pages` 와 `wiki/tasks` 에서 함께 고친다. 앱은 없는 페이지만 깨진 링크로 표시하고, 없는 섹션은 표시하지 않으므로 직접 확인한다.
- 페이지 제목, 섹션 제목, 코드 이름 소제목은 본문에서 자동 링크되는 용어가 된다.

## 실행과 확인

- 사용자는 `유찬위키 실행.bat` 으로 켠다. 창 없이 서버가 켜지고, 위키 화면을 모두 닫고 5분이 지나면 꺼진다.
- 화면 확인이 필요할 때는 `node app/server.js` 로 로컬 서버를 띄워 브라우저로 확인한다(4567 포트는 사용자의 서버가 쓰고 있을 수 있음에 유의).
- 문법 확인: `node --check app/server.js`, `node --check app/public/app.js`
- 수치 확인(기록하지 않음): `node app/stats.js --print`
- 정적 사이트 확인: `node app/export.js`

## 주의할 점

- `server.js` 를 고치면 켜져 있는 서버를 다시 시작해야 반영된다. `유찬위키 실행.bat` 을 다시 실행하면 `launch.ps1` 이 예전 서버를 끄고 새로 켠다. 예전 서버에서 설정을 저장하면 새로 추가한 설정 값이 지워진다.
- 설정 항목을 추가할 때는 `app/server.js`(`SETTING_DEFAULTS`, `SETTING_RANGE`), `app/public/app.js`(`SKILL_SETTINGS`, `checkWiki`), `wiki/settings.json`, 최신화 스킬(`.claude` 및 `.agents`)을 함께 고친다.
- `.bat` 파일은 CRLF 와 ASCII 로만 쓴다. LF 로 저장하면 `cmd` 가 줄을 잘못 읽는다.
- `launch.ps1` 은 UTF-8 BOM 으로 저장하고 PowerShell 7(`pwsh`)로 실행한다. Windows PowerShell 5.1 은 스크립트 실행이 막혀 있을 수 있다.
- `stats.js` 는 앱 화면 코드를 `jsdom` 에서 돌려 홈 화면의 `data-stat` 숫자를 읽는다. 홈의 숫자 칸을 바꾸면 `stats.js` 도 확인한다.
- 색은 `style.css` 의 `light-dark(라이트, 다크)` 한 곳에서만 정한다. 새 색도 같은 방식으로 추가한다.
- 화면에서 쓰는 라이브러리는 `node_modules` 에서 읽는다. 패키지를 추가하면 `launch.ps1` 이 다음 실행 때 설치한다.
