---
title: CharacterController
icon: 4️⃣
notion: 407438ea171f816cb7c2e097478186fe
source: [[3D 정리과제]] · 1일차
---
# CharacterController

- 물리 엔진의 복잡한 힘 계산 없이 캐릭터의 이동과 충돌 처리를 쉽게 구현할 수 있도록 제공하는 컴포넌트이다.
- 질량이나 물리적 힘의 영향 없이 코드로 이동을 직접 제어한다.
- 벽면 슬라이딩, 계단 오르기, 경사면 이동 등의 기본적인 충돌 처리를 자체적으로 지원한다.
- 주로 1인칭 또는 3인칭 플레이어 캐릭터의 이동 구현에 사용된다.
![](../images/CharacterController-1796475219879.png)

# 주요 프로퍼티

### 1. Slope Limit

- 캐릭터가 올라갈 수 있는 최대 경사각이다.
- 기본값은 45도이다.

### 2. Step Offset

- 캐릭터가 밟고 올라갈 수 있는 계단 등의 최대 높이이다.
- 설정된 높이 이하의 장애물은 멈춤 없이 자연스럽게 올라갈 수 있다.
- 캐릭터의 Height보다 작아야 한다.

### 3. Skin Width

- 충돌 계산 시의 여유 공간이다.
- 떨림 및 관통 방지를 위해 존재한다.

### 4. Min Move Distance

- 캐릭터가 이 거리 미만으로 이동할 경우 무시한다.
- 최적화를 위해 존재한다.

### 5. Center

- 캐릭터의 로컬 좌표계 기준으로 캡슐 콜라이더의 중심 위치를 설정하는 프로퍼티이다.
- 트랜스폼의 위치를 기준으로 콜라이더의 위치를 { X, Y, Z } 방향으로 이동시킬 때 사용한다.

### 6. Radius

- 캐릭터 캡슐 콜라이더의 반지름을 설정하는 프로퍼티이다.
- 캐릭터의 두께를 결정한다.

### 7. Height

- 캐릭터 캡슐 콜라이더의 전체 높이를 설정하는 프로퍼티이다.
- 캐릭터의 세로 크기를 결정한다.

# CollisionFlags

### 개요

- 유니티의 CharacterController 컴포넌트로 캐릭터를 이동 시켰을 때, 캡슐 콜라이더의 어느 부위가 주변 환경과 충돌했는지 알려 주는 비트 플래그 열거형이다.
- Rigidbody의 OnCollisionEnter 대신 CharacterController.Move()를 사용하는 3D 캐릭터에서 바닥 착지 여부, 천장 머리 부딪힘, 벽 충돌을 판별할 때 사용된다.
- 비트 플래그 방식이기 때문에 == 연산자가 아니라 비트 AND 연산자를 사용해 특정 비트가 켜져 있는지 확인해야 한다.

### CollisionFlags 예시 코드

```
using UnityEngine;

public class PlayerMovement : MonoBehaviour
{
    private CharacterController controller;
    private Vector3 velocity;

    void Start()
    {
        controller = GetComponent<CharacterController>();
    }

    void Update()
    {
        Vector3 move = new Vector3(Input.GetAxis("Horizontal"), 0, Input.GetAxis("Vertical"));
        
        // Move() 메서드는 이동 결과로 발생한 CollisionFlags를 반환함
        CollisionFlags flags = controller.Move((move * 5f + velocity) * Time.deltaTime);

        // 1. 발바닥이 바닥에 닿았는지 검사 (비트 연산 필수!)
        if ((flags & CollisionFlags.Below) != 0)
        {
            Debug.Log("바닥에 착지함!");
            velocity.y = -2f; // 바닥에 안정적으로 붙어있도록 약한 하향 힘 유지
        }

        // 2. 점프 중 머리가 천장에 부딪혔는지 검사
        if ((flags & CollisionFlags.Above) != 0)
        {
            Debug.Log("천장에 머리 부딪힘!");
            if (velocity.y > 0) velocity.y = 0f; // 상승 속도 즉시 제거
        }

        // 3. 옆면이 벽에 부딪혔는지 검사
        if ((flags & CollisionFlags.Sides) != 0)
        {
            Debug.Log("벽에 부딪힘!");
        }
    }
}
```

### CharacterController에서의 활용
- 물리 엔진(Rigidbody)을 사용하지 않고 스크립트로 직접 캐릭터를 움직이기 때문에 방금 이동한 결과 어디에 부딪혔는지를 스스로 판단해 후속 동작을 결정해야 한다.
- CollisionFlags를 사용해 캡슐 콜라이더의 발, 머리, 옆 충돌을 구분해 점프, 천장 반동, 벽 타기 등의 핵심 액션을 정교하게 제어할 수 있다.


# 비트마스크

### 개요

- 정수를 이루는 각각의 비트를 하나의 스위치처럼 사용하여, 여러 개의 상태나 옵션을 숫자 하나로 묶어 저장하고 관리하는 기법이다.
- CollisionFlags나 LayerMask, 캐릭터의 상태 이상을 관리할 때 주로 사용된다.
- CPU가 가장 빠르게 처리하는 기본 비트 연산만 사용하므로 List나 HashSet으로 상태를 검사하는 것보다 압도적으로 빠르다.
- 멀티플레이 게임에서 캐릭터의 수십 가지 상태 정보를 패킷으로 보낼 때 정수 1개만 전송하면 되므로 데이터 용량이 획기적으로 줄어든다.

### 유니티에서의 비트마스크 활용 예시 코드
```
using System;
using UnityEngine;

// [Flags] 어트리뷰트를 붙이면 유니티 인스펙터에서 다중 선택 드롭다운으로 표시됨!
[Flags]
public enum StatusEffect
{
    None   = 0,       // 0000 (0)
    Poison = 1 << 0,  // 0001 (1)
    Stun   = 1 << 1,  // 0010 (2)
    Burn   = 1 << 2,  // 0100 (4)
    Freeze = 1 << 3   // 1000 (8)
}

public class PlayerStatus : MonoBehaviour
{
    public StatusEffect currentStatus = StatusEffect.None;

    void Start()
    {
        // 1. 상태 추가 (중독 + 화상)
        currentStatus |= StatusEffect.Poison;
        currentStatus |= StatusEffect.Burn;

        // 2. 상태 확인 (화상이 걸려 있는지 검사)
        if ((currentStatus & StatusEffect.Burn) != 0)
        {
            Debug.Log("화상 피해를 입는 중!");
        }

        // 3. 상태 제거 (중독만 해제)
        currentStatus &= ~StatusEffect.Poison;
    }
}
```

### 비트 연산자

| **연산 기호** | **이름** | **역할** | **예시 코드 (state 변수 기준)** |
| --- | --- | --- | --- |
| **`<<`** | 시프트 (Shift) | `1`을 왼쪽으로 $n$칸 밀어 자릿수 생성 | `1 << 2` → `0100` (십진수 `4`) |
| **`\|`** | 비트 OR | 특정 스위치 **켜기 (상태 추가)** | `state \|= POISON;` |
| **`&`** | 비트 AND | 특정 스위치가 **켜져 있는지 확인 (검사)** | `(state & POISON) != 0` |
| **`~`** | 비트 NOT | `0`과 `1`을 뒤집음 (주로 `& ~`로 **스위치 끄기**) | `state &= ~POISON;` (상태 제거) |
