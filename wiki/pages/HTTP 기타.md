---
title: HTTP 기타
icon: 4️⃣
---
# PUT

### 개요
- 요청 본문의 내용으로 대상 리소스를 전체 교체하거나, 지정한 URL에 리소스가 없으면 새로 생성할 때 사용하는 HTTP 메서드이다.
- "이 주소의 리소스를 이 데이터 상태로 맞춰 달라"는 계약이다.
- 대상 리소스를 통째로 덮어쓰는 계약이므로 누락된 필드가 있으면 초기화나 오류로 해석될 수 있다.
- 기본적으로 부분 수정이 아니라 리소스의 전체 필드를 담은 본문을 전송한다.
- 응답 자체는 기본적으로 캐시되지 않으며, PUT이 성공하면 해당 URI에 저장된 기존 캐시는 무효화된다.

![CRUD와 PUT 메서드 위치](../images/HTTP_프로토콜-1797824555809.png#w=50)

### 핵심 특성

| 특성 | 설명 |
| --- | --- |
| 비안전성 (Unsafe) | - 서버의 리소스 상태를 생성하거나 덮어쓰는 쓰기 동작이다. |
| 멱등성 (Indepotent) | - 같은 PUT 요청을 1번 보내든 10번 보내든 최종 리소스 상태가 동일하다.<br>- 네트워크 타임아웃 후 재시도가 비교적 안전하다. |

### 주의사항
- 프론트엔드에서 `email`만 바꿨는데 PUT /api/users/42로 { "email": "new@example.com" }만 보내면, 서버 구현에 따라 `name`이나 `role`이 `null`로 덮어써질 수 있다.
- 일부 필드만 바꿀 때는 `PATCH`를 쓰는 편이 안전하다.
- 두 클라이언트가 동시에 `PUT`을 날리면 나중 요청이 앞선 수정을 조용히 덮어쓸 수 있다.
- If-Match 헤더와 ETag를 조합해 변경 충돌 시 412 Precondition Failed 또는 409 Conflict를 반환하도록 설계하면 안전하다.
- 클라이언트가 임의 ID로 PUT 생성하는 것을 막아야 하는 API라면, 존재하지 않는 ID에 대해 201 대신 404 Not Found를 반환하도록 정책을 고정해야 한다.

# PATCH
### 개요
- 변경하려는 일부 필드나 수정 지시사항만 전송해 리소스를 부분 수정하는 HTTP 메서드이다.
- 필드 수가 많은 리소스에서 단 하나의 속성만 바꿀 때 불필요한 전체 데이터 전송과 덮어쓰기 위험을 줄여 준다.
- 실무에서는 주로 JSON Merge Patch와 JSON Patch 두 가지 표준 형식을 사용한다.
- 요청 본문에는 리소스의 전체 표현이 아니라, 기존 리소스를 어떻게 변형할지에 대한 변경 명세가 담긴다.

### 핵심 특성

| 특성 | 설명 |
| --- | --- |
| 비안전성 (Unsafe) | 서버의 기존 리소스 상태를 수정하는 쓰기 동작이다. |
| 조건부 멱등성 (Not Necessarily Idempotent) | 어떻게 설계하느냐에 따라 멱등할 수도, 아닐 수도 있다. |
| 원자성 (Atomicity) | 부분 수정 작업 중 하나라도 실패하면 리소스를 부분적으로만 바꾼 채 남기지 않고 전체 변경을 롤백해야 한다. |

### JSON Merge Patch (RFC 7396)
- 바꿀 필드만 일반 JSOM 객체 형태로 보내는 가장 직관적인 방식이다. 값을 null로 보내면 해당 필드를 삭제하는 의미로 동작한다.
```http
PATCH /api/users/42 HTTP/1.1
Host: api.example.com
Content-Type: application/merge-patch+json

{
  "email": "new@example.com",
  "nickname": null
}
```

### JSON Patch (RFC 6902)
- `add`, `remove`, `replace`, `move`, `copy`, `test`같은 연산 배열로 정밀하게 조작하는 방식이다.
- 배열의 특정 인덱스 수정이나 조건 검증에 유리하다.

```http
PATCH /api/users/42 HTTP/1.1
Host: api.example.com
Content-Type: application/json-patch+json

[
  { "op": "test", "path": "/role", "value": "editor" },
  { "op": "replace", "path": "/email", "value": "new@example.com" },
  { "op": "add", "path": "/tags/-", "value": "verified" }
]
```

### 주의사항
- 두 사용자가 동시에 같은 리소스를 PATCH 할 때 의도치 않은 덮어쓰기를 막으려면 `If-Match: "<ETag>"` 헤더를 함께 받아 버전이 다를 경우 `412 Precondition Failed`를 반환한다.
- 문법은 맞지만 패치 연산을 적용할 수 없는 상태라면 `422 Unprocessable Entity` 또는 `409 Conflict`를 반환하고, 성공 시에는 갱신된 리소스와 함께 `200 OK`를 돌려주거나 본문 없이 `204 No Content`를 반환한다.

# DELETE

### 개요
- 클라이언트가 지정한 URL의 리소스를 삭제하도록 서버에 요청하는 HTTP 메서드이다.
- 게시글 삭제/계정 탈퇴/장바구니 항목 제거 등 리소스의 수명 주기를 끝낼 때 사용한다.

![API 경유 요청-응답 흐름](../images/HTTP_기타-1797828288922.png#w=75)

### 핵심 특성
| 특성 | 설명 |
| --- | --- |
| 비안전성 (Unsafe) | 서버의 기존 리소스 상태를 수정하는 쓰기 동작이다. |
| 멱등성 (Idempotent) | 같은 `DELETE /posts/10`을 1번 보내든 여러 번 보내든 최종 결과를 "10번 글이 존재하지 않는 상태"로 동일하다. |

# OPTIONS
:::todo
- 채울 내용
:::

# Response 응답 코드

:::todo 서버 정리과제 1일차
:::

# REST API

:::todo 서버 정리과제 4일차
:::
