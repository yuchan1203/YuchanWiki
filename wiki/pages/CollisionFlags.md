---
title: CollisionFlags
icon: 4️⃣
---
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
