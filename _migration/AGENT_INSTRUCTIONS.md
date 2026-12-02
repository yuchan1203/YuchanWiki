# 노션 → 로컬 원본 저장 작업 지침

목표: 노션 「유찬위키」의 하위 페이지를 **내용을 한 글자도 바꾸지 않고** 로컬 파일로 저장한다.
변환(Markdown 정리)은 나중에 스크립트가 하므로, 여기서는 받아온 그대로 저장만 한다.

## 준비
먼저 ToolSearch로 다음 두 도구를 한 번에 불러온다.
`select:mcp__a5eb5f71-b235-4ea7-bec6-4e3aec379ba1__notion-fetch,mcp__a5eb5f71-b235-4ea7-bec6-4e3aec379ba1__notion-get-file-download-urls`

## 페이지마다 할 일
1. `notion-fetch` 를 `id` = 페이지 ID 로 호출한다.
2. `C:\YuchanWiki\_migration\raw\<페이지ID>.txt` 에 UTF-8로 다음 형식으로 저장한다 (Write 도구 사용).

```
title: <properties 의 title 값>
icon: <이모지 아이콘. 이모지가 아니면 빈칸>
truncated: <응답의 truncated / unknown_block_ids 정보. 없으면 no>
---
<content 태그 안쪽 텍스트 전체>
```

   - `<content>` 와 `</content>` **사이의 텍스트만** 그대로 옮긴다. 앞뒤의 `<page ...>`, `<properties>`, `<iconMetadata>` 는 쓰지 않는다.
   - 응답은 JSON 문자열이므로 디코딩한 실제 텍스트로 쓴다: `\n` → 실제 줄바꿈, `\"` → `"`, `\\` → `\`.
     예: JSON 안의 `\\{` 는 파일에 `\{` 로 쓴다 (노션의 이스케이프 백슬래시 하나는 그대로 남긴다).
   - 태그(`<h1 color="red_bg">`, `<callout ...>`, `<code>`, `<image ...>`, `<mention ...>`, `<span ...>`, `<toggle>`, `<table>` 등)를 **지우거나 바꾸지 말고** 그대로 둔다.
   - 오타 수정, 요약, 번역, 줄 정리 등 어떤 편집도 하지 않는다. 길어도 생략하지 않는다.
3. 내용에 `notion-file-block://` 로 시작하는 참조(이미지·파일)가 있으면:
   - 그 참조 문자열들을 모아 `notion-get-file-download-urls` 를 호출한다.
   - 받은 URL은 몇 분 안에 만료되므로 **바로** Bash로 내려받는다:
     `curl -sSfL -o "C:/YuchanWiki/wiki/images/<페이지ID>-<번호>.<확장자>" "<URL>"`
     (번호는 1부터, 확장자는 참조의 `name=` 값에서 가져오고 없으면 png)
   - `C:\YuchanWiki\_migration\raw\<페이지ID>.images.tsv` 에 한 줄에 하나씩 `<참조 문자열 전체>\t<저장한 파일명>` 을 쓴다.
   - 내려받은 파일 크기가 0이거나 실패하면 보고에 적는다.
4. 내용 안에 `<page url=...>` 태그(하위 페이지)가 있으면 **가져오지 말고** 보고에만 제목과 URL을 적는다.

## 보고 (짧게)
페이지별로 한 줄: `ID | 제목 | ok/실패 | 이미지 N개 | 하위페이지 | 특이 태그(table, toggle, column, 그 외 처음 보는 태그)`.
마지막에 전체 성공/실패 수.
