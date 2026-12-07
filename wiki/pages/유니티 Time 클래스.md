---
title: 유니티 Time 클래스
icon: 4️⃣
---
# 유니티 Time 클래스 프로퍼티

### `Time.timeScale`
- 게임 내 시간이 흐르는 배속을 조절하는 설정이다.
- 기본값은 1.0f이다.
- 0.0f부터 100.0f까지 설정할 수 있다.
- 타격감 연출, 게임 오버 처리, 배속 기능 등 게임의 템포를 조절하는 핵심 기믹으로 광범위하게 활용된다.
- 게임 일시정지, 히트스톱, 슬로우 모션 연출, 시뮬레이션 및 방치형 게임의 배속 기능, 튜토리얼 가이드, QTE 등에 사용된다.
```cs
using UnityEngine;

public class TimeManager : MonoBehaviour
{
    private float currentBaseSpeed = 1f; // 현재 설정된 배속 (1배속, 2배속 등)
    private bool isPaused = false;

    // 1. 배속 변경 버튼용 (예: 1f, 2f, 3f)
    public void SetGameSpeed(float speed)
    {
        currentBaseSpeed = speed;
        if (!isPaused)
        {
            Time.timeScale = currentBaseSpeed;
            // 슬로우 모션 시 물리 연산도 부드럽게 유지하려면 fixedDeltaTime도 함께 비례 조정
            Time.fixedDeltaTime = 0.02f * Time.timeScale;
        }
    }

    // 2. 일시정지 토글용
    public void SetPause(bool pause)
    {
        isPaused = pause;
        Time.timeScale = isPaused ? 0f : currentBaseSpeed;
    }
}
```

### `Time.unscaledDeltaTime`
- Time.timeScale의 배속 설정의 영향을 받지 않고 현실 세계의 시간 그대로 흐르는 프레임 간격을 나타낸다.
- timeScale이 0이던, 0.2이던, 3이던 상관없이 현실 시간 흐름대로 움직여야 하는 요소를 구현할 때 사용한다.
- 일시정지 중 UI 에니메이션 및 팝업 연출, 슬로우 모션 중 플레이어 카메라 및 조준 제어, 실제 플레이 시간 및 실시간 쿨타임 측정, 셰이더 및 파티클 이펙트 유지 등에 사용된다.
- maximumDeltaTime 클램핑이라는 안전장치가 존재한다.

### `Time.deltaTime`
- 이전 프레임이 완료된 시점부터 현재 프레임이 시작될 때까지 걸린 시간 단위이다.
- 캐릭터의 이동 속도나 타이머가 현실 시간과 똑같은 속도로 움직이게 보정해주는 핵심 도구이다.
- FixedUpdate()에서는 Time.deltaTime을 따로 곱할 필요가 없기 때문에 주의해야 한다.

### 유니티 시간 프로퍼티 비교
| **프로퍼티** | **설명** | **timeScale = 0 (일시정지) 일 때** | **timeScale = 0.5 (슬로우 모션) 일 때** |
| --- | --- | --- | --- |
| **`Time.timeScale`** | 게임 시간의 배속 설정 (기본값 `1.0`) | `0` | `0.5` |
| **`Time.deltaTime`** | `timeScale`이 **적용된** 이전 프레임과의 시간 차이 | **`0`이 됨** (이동/타이머 정지) | 실제 시간의 **절반**으로 줄어듦 |
| **`Time.unscaledDeltaTime`** | `timeScale`을 **무시한** 실제 이전 프레임과의 시간 차이 | **정상 작동** (예: 60fps 기준 `0.0167초`) | **정상 작동** (실제 시간 그대로 흐름) |
