---
title: AI 자동화
icon: 7️⃣
notion: 407438ea171f8154852af2f3533a8322
source: [9일차](https://app.notion.com/p/3d1438ea171f80418c2cdde32206e2bc)
---

# GitHub Actions

- GitHub 저장소 이벤트를 감지하여 { 빌드, 테스트, 배포 }등 전체 개발 워크플로우를 자동화하는 CI/CD 플랫폼이다.
- 코드 저장소 내부에서 CI/CD 설정을 코드로 직접 관리한다.
- 검증된 오픈소스 Action을 가져와 파이프라인을 수월하게 구축할 수 있다.
- `Repository Secrets` 기능으로 API Key나 인증 토큰을 코드 노출 없이 안전하게 주입할 수 있다.

# Workflow

- GitHub Actions에서 하나 이상의 작업을 실행하는 최상위 자동화 프로세스로, `.github/workflows/` 경로에 YAML(`.yml`) 파일 형식으로 작성한다.
- 아래 코드는 기본 YAML 구조의 예시이다.

```yaml
name: CI Pipeline # GitHub Actions 화면에서 이 워크플로우를 식별하기 위해 표시되는 이름이다.

on:
  push:
    branches: [ "main" ] # 실행 조건(트리거) 설정이다.

jobs: # 실행할 작업 그룹을 정의하는 블록이다.
  build-and-test: # 사용자가 임의로 부여한 작업의 고유 식별자(ID)이다.
    runs-on: ubuntu-latest # 작업을 수행할 가상 머신의 운영체제 환경을 지정한다.
    steps: # 가상 머신 내부에서 순차적으로 실행될 세부 명령어들의 목록이다.
      - name: Check out code # 마켓플레이스에서 제공하는 재사용 액션을 호출한다.
        uses: actions/checkout@v4 # 가상 머신 환경 내로 현재 Git 저장소의 소스 코드를 다운로드해 가져온다.

      - name: Run Build # 가상 머신의 셸에서 입력한 리눅스 명령어를 직접 실행한다.
        run: echo "Building project..." # 실제 환경에서는 이 위치에 실제 명령어가 들어간다.
```

# Gemini API

- 구글의 { 대형 언어 모델, 멀티모달 AI }를 { 애플리케이션, 서비스, CLI 스크립트 }등에 연동하여 사용할 수 있도록 제공하는 개발자용 인터페이스이다.
- 텍스트뿐만 아니라 이미지, 오디오, 비디오, PDF 문서 등의 다양한 미디어를 동시에 입력받아 분석할 수 있다.
- 대용량 토큰 컨텍스트 창을 제공하여 전체 소스코드나 방대한 문서 집합을 한 번에 입력 처리할 수 있다.
- JSON 등 사전에 정의한 데이터 포맷에 맞춘 안정적인 응답 생성이 가능하다.
- 외부 API 호출, Web 검색, 실행 도구 연동을 통한 에이전트 기능이 존재한다.
- GitHub Actions 및 CLI 도구와 결합하여 { 자동 코드 리뷰, PR 요약, 문서화 작성 }등에 사용할 수 있다.
- { 챗봇, 자동 요약, 데이터 추출, 추론 서비스 } 등을 만들 때 사용할 수 있다.

# run-gemini-cli

- 구글이 공식 제공하는 GitHub Action으로, GitHub 저장소 내에서 Gemini AI를 이용해 개발 자동화를 수행하도록 돕는 도구이다.
- Pull Request가 생성되거나 수정될 때 변경된 코드를 분석하여 { 개선점, 버그, 스타일 이슈 }를 코멘트로 남길 수 있다.
- 등록되는 이슈의 내용을 분석하여 자동으로 라벨을 지정하거나 초동 답변을 작성할 수 있다.
- PR이나 Issue 댓글에서 { 코드 수정, 단위 테스트 작성, 디버깅 지원 }을 즉시 요청할 수 있다.

# Repository Secrets

- { API 키, 액세스 토큰, 비밀번호 }같은 민감한 데이터를 GitHub 저장소에 암호화하여 저장하고, GitHub Actions 워크플로우에서 안전하게 참조할 수 있도록 지원하는 보안 환경 변수 기능이다.
- 저장 시 암호화되어 관리되며, 워크플로우가 실행되는 가상 머신 환경 내부에서만 복호화되어 사용된다.
- 워크플로우 실행 로그에 Secret 값이 출력되더라도 자동으로 `***` 처리되어 노출을 방지한다.
- 소스코드나 YAML 파일에 API 키를 하드코딩하지 않고 안전하게 격리할 수 있다.
- 아래는 Workflow YAML 활용 예시이다.

```yaml
steps: # 가상 머신 환경 내에서 순차적으로 실행될 세부 작업들의 목록 시작점이다.
  - name: Run Gemini CLI Action # GitHub Actions 실행 로그 화면에서 이 단계를 식별하기 위한 제목으로 표기된다.
    uses: google-github-actions/run-gemini-cli@v1 # 구글이 공식 제공하는 액션을 마켓플레이스에서 불러와 실행한다.
    env: # 해당 스텝 내부에서 사용할 환경 변수를 정의하는 블록이다.
      GEMINI_API_KEY: ${{ secrets.GEMINI_API_KEY }} # Repository Secrets에 저장해 둔 실제 API 키 값을 복호화하여 보안 상태로 주입하며, 코드 노출이나 실행 로그 기록을 자동 차단한다.
```

# Triggers

- GitHub Actions 워크플로우가 실행되는 시점과 조건을 결정하는 이벤트 설정 구문이다.
- 아래는 YAML 예시이다.

```yaml
on: # 워크플로우가 언제 실행될지 조건들을 정의하는 최상위 블록이다.
  push: # 저장소에 코드가 push될 때 동작하도록 감지한다.
    branches: [ "main" ] # 오직 main 브랜치로 푸시될 때만 실행되며, 다른 브랜치의 푸시는 무시한다.
    paths-ignore:
      - '**.md' # 변경된 파일이 마크다운 문서뿐이라면 불필요한 실행을 방지하기 위해 워크플로우를 건너뛴다.
  pull_request: # Pull Request 관련 이벤트가 발생했을 때 감지한다.
    types: [ opened, reopened ] # PR이 새로 생성되거나, 열려있다 닫힌 PR이 다시 열릴 때만 워크플로우를 동작시킨다.
  workflow_dispatch: # GitHub Actions 탭에서 Run workflow 버튼을 클릭해 사용자가 원할 때 직접 실행할 수 있다.
```
