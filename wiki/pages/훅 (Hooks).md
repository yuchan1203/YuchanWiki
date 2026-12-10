---
title: 훅 (Hooks)
icon: 4️⃣
---
# 훅 (Hooks)

:::todo 하네스 엔지니어링 정리과제 4일차
- 어떤 훅들이 있는지
- 하네스 엔지니어링에서 다른 개발자/프로젝트는 훅을 어떻게 활용하는지 서칭/정리
:::

### 개요
- 세션 시작, 도구 실행 전/후, 응답 종료 같은 특정 라이프사이클 이벤트 시점에 사용자가 정의한 셀 명령어나 스크립트를 자동으로 실행하는 결정론적 제어 장치이다.
- LLM의 판단에 의존하지 않고 코드 레벨에서 예외 없이 동작을 강제한다.
- 사용자의 현재 터미널 권한으로 셸 명령어를 직접 실행한다.
- 외부에서 가져온 `.claude/settings.json`을 적용할 때는 등록된 스크립트 내용을 먼저 검토해야 한다.
- 규칙과 조합할 때는 "90%의 코딩 스타일은 Rules로 안내하고, 절대 어기면 안 되는 10%의 보안/포맷팅은 Hook로 강제한다"는 기준으로 나누면 깔끔하다.
![훅 라이프사이클 흐름](../images/Claude_Code_구성_요소-1796793128904.png#w=25)

### 라이프사이클 이벤트

| 이벤트 시점 | 발생 타이밍 | 주요 활용 사례 |
| --- | --- | --- |
| `SessionStart` | 세션이 처음 시작되거나 재개될 때 | 개발 환경 변수 주입, 현재 Git 브랜치·상태 컨텍스트 자동 출력 |
| `UserPromptSubmit` | 사용자가 프롬프트를 전송한 직후 | 프롬프트 내 민감 정보(API 키 등) 필터링, 추가 지침 주입 |
| `PreToolUse` | Claude가 도구(`Bash`, `Edit`, `Write` 등)를 실행하기 직전 | `rm -rf`, `git push --force`, `.env` 수정 등 위험 작업 사전 차단 |
| `PostToolUse` | 도구 실행이 완료된 직후 | 파일 수정 후 자동 포맷팅(`Prettier`, `gofmt`), 린트·타입 체크 |
| `Stop` | Claude가 현재 턴의 응답을 마치고 멈추려 할 때 | 테스트 통과 여부 확인 후 미통과 시 작업 계속 진행 강제 |
| `Notification` | Claude가 사용자 승인·입력을 기다리며 알림을 보낼 때 | macOS 알림창, Slack 웹훅 등으로 작업 완료·대기 알림 전송 |

### 설정 위치와 구조
```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [
          {
            "type": "command",
            "command": "python3 .claude/hooks/protect-env.py"
          }
        ]
      }
    ],
    "PostToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [
          {
            "type": "command",
            "command": "npx prettier --write \"$CLAUDE_FILE_PATHS\""
          }
        ]
      }
    ]
  }
}
```

### 종료 코드를 통한 제어
- `PreToolUse`같은 차단 가능 이벤트에서는 훅 스크립트가 반환하는 종료 코드와 표준 출력에 따라 Claude Code의 다음 행동이 결정된다.
1. `Exit Code 0`일 경우 작업을 정상 진행한다.
2. `Exit Code 2`일 경우 도구 실행을 즉시 중단하고 스크립트가 `stderr`로 출력한 에러 메시지를 Claude에게 돌려보낸다.
3. 그 외 종료 코드일 경우 비차단 오류로 간주되어 사용자에게 경고만 표시하고 작업은 계속 진행된다.
