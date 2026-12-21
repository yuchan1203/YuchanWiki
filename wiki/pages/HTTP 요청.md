---
title: HTTP 요청
icon: 2️⃣
---
# 리퀘스트 (Request)

### 개요
- 클라이언트가 서버에 특정 동작이나 리소스를 요구할 때 보내는 메시지이다.
- 요청 줄, 헤더, 빈 줄, 본문으로 구성된다.
- `GET`, `HEAD`는 상태를 바꾸지 않아야 하고, `PUT`·`DELETE`는 여러 번 호출해도 결과가 같아야 재시도가 안전하다.
- 쿼리 문자열은 로그, 히스토리, Referer에 남기 쉬우므로 토큰이나 비밀번호는 본문이나 헤더로 다룬다.
- 브라우저 교차 출처 요청에서 단순 요청 조건을 벗어나면 본 요청 전에 `OPTIONS` 사전 요청이 먼저 전송된다.

![HTTP POST 요청 메시지 구조](../images/HTTP_프로토콜-1797814536821.png#w=75)

### 구성 요소

| 요소 | 설명 |
| --- | --- |
| 요청 줄 (Request Line) | `메서드 SP 요청-타깃 SP 버전` 형식이다. |
| 헤더 (Headers) | 요청의 맥락과 제어 정보를 `이름: 값` 쌍으로 전달한다. |
| 빈 줄 (CRLF) | 헤더 끝과 본문 시작을 구분하는 필수 구분선이다. |
| 본문 (Body) | 서버로 전송할 데이터이다. |

### 요청 헤더

| 헤더 | 역할 | 예시 |
| --- | --- | --- |
| `Host` | 요청 대상 도메인 | `Host: api.example.com` |
| `Accept` | 클라이언트가 수용 가능한 응답 형식 | `Accept: application/json` |
| `Content-Type` | 본문 데이터의 MIME 타입 및 인코딩 | `Content-Type: application/json; charset=utf-8` |
| `Authorization` | 인증 자격 증명 | `Authorization: Bearer <token>` |
| `User-Agent` | 요청을 보낸 클라이언트 정보 | `Mozilla/5.0 ...` |
| `Cookie` | 서버가 발급한 상태 유지용 쿠키 | `Cookie: session_id=abc123` |

### GET 예시
```http
GET /users/42 HTTP/1.1
Host: api.example.com
Accept: application/json
Authorization: Bearer eyJhbGciOi...
```

### POST 예시
```http
POST /posts HTTP/1.1
Host: api.example.com
Content-Type: application/json
Content-Length: 39

{"title":"새 글","published":true}
```

# 메서드 (Method)

### 개요
- 클라이언트가 요청 줄에 담아 서버에 어떤 동작을 수행할지 지시하는 동사이다.
- 같은 URL이라도 메서드에 따라 조회, 생성, 수정, 삭제 등 의미가 달라진다.

![CRUD와 주요 HTTP 메서드 대응](../images/HTTP_프로토콜-1797815006867.png#w=50)

### 주요 메서드

| 메서드 | 주된 역할 | 요청 Body | 안전 | 멱등 | 캐시 가능 |
| --- | --- | --- | --- | --- | --- |
| `GET` | 리소스 조회 | 지양/미사용 | O | O | O |
| `HEAD` | `GET`과 동일하나 헤더만 조회 | 지양/미사용 | O | O | O |
| `POST` | 리소스 생성, 작업·제출 처리 | 보통 있음 | X | X | 조건부 |
| `PUT` | 리소스 전체 교체 | 있음 | X | O | X |
| `PATCH` | 리소스 일부 수정 | 있음 | X | 설계 의존 | X |
| `DELETE` | 리소스 삭제 | 선택/미사용 | X | O | X |
| `OPTIONS` | 지원 메서드·CORS 정책 확인 | 선택 | O | O | X |

![대표 HTTP 요청 메서드 9종](../images/HTTP_프로토콜-1797815081789.png#w=50)

### 핵심 성질

| 성질 | 설명 |
| --- | --- |
| 안전성 (Safe) | - 서버의 리소스 상태를 변경하지 않는 성질이다.<br>- `GET`, `HEAD`, `OPTIONS`가 해당하며, 브라우저 프리페치나 크롤러가 호출해도 부작용이 없어야 한다. |
| 멱동성 (Idempotent) | - 같은 요청을 1번 보내든 여러 번 보내든 최종 서버 상태가 같은 성질이다.<br>- 네트워크 타임아웃 후 재시도를 안전하게 걸 수 있는지 판단하는 기준이 된다. |
