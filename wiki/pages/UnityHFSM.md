---
title: UnityHFSM
icon: 3️⃣
---
# UnityHFSM

### HFSM VS UnityHFSM

| 구분 | 일반(이론적) HFSM | UnityHFSM (라이브러리) |
| --- | --- | --- |
| 핵심 개념 | 상태를 상위/하위 계층으로 묶어 전이(화살표)를 단순화 | 이론적 HFSM 구조를 C# 코드(람다식 등)로 즉시 조립하도록 구현 |
| 상태 클래스 작성 | 상태마다 별도의 C# 클래스 파일을 생성하는 것이 일반적 | 클래스를 안 만들고 람다 함수(`onLogic`, `onEnter` 등)만으로 한 파일에 상태 정의 가능 |
| 전이(Transition) 방식 | 이벤트 발생 시 정해진 규칙에 따라 상태 이동 | 조건부 전이(`Transition`), 동적 전이(`TransitionOnDynamic`), 역방향 전이(`ReverseTransition`) 지원 |
| Unity 최적화 | 엔진 비종속적 (직접 `Update`, 코루틴 등을 연결해야 함) | `Update()` 루프, 코루틴(`CoState`), 타이머(`TransitionAfter`) 등이 기본 내장됨 |

### UnityHFSM만의 핵심 기능
- `new State(onEnter: ..., onLogic: ...)`형태로 한 스크립트에서 간결하게 상태를 조립할 수 있다.
- 3초 뒤에 자동으로 다음 상태로 전환하거나, 폴링 방식과 트리거 방식을 자유롭게 섞어 쓸 수 있다.
- `IEnumerator`코루틴을 상태 로직으로 바로 넣을 수 있어, 시간차 공격 패턴이나 연출 시퀀스를 짜기가 매우 수월하다.
- `StateMachine`클래스가 `StateBase`를 상속받아서 상태 머신 안에 또 다른 상태 머신을 일반 상태처럼 몇 단계든 무한히 중첩시킬 수 있다.

### 코드 예시
```cs
using UnityEngine;
using UnityHFSM; // UnityHFSM 네임스페이스

public class EnemyAI : MonoBehaviour
{
    private StateMachine fsm;

    void Start()
    {
        fsm = new StateMachine();

        // 1. 상위 상태 머신(Combat) 생성 (HFSM 구조)
        var combatFsm = new StateMachine();
        combatFsm.AddState("Chase", onLogic: state => ChasePlayer());
        combatFsm.AddState("Attack", onLogic: state => AttackPlayer());
        
        // 하위 상태 간 전이 조건
        combatFsm.AddTransition("Chase", "Attack", t => DistanceToPlayer() < 2f);
        combatFsm.AddTransition("Attack", "Chase", t => DistanceToPlayer() >= 2f);

        // 2. 최상위 상태 머신에 일반 상태(Patrol)와 상위 상태(Combat) 등록
        fsm.AddState("Patrol", onLogic: state => PatrolArea());
        fsm.AddState("Combat", combatFsm); // 상태 머신 자체를 상태로 추가

        // 3. 상위 레벨 전이: 순찰 중 플레이어 발견 시 Combat(내부적으로 Chase 시작)으로 전이
        fsm.AddTransition("Patrol", "Combat", t => CanSeePlayer());
        fsm.AddTransition("Combat", "Patrol", t => !CanSeePlayer());

        fsm.SetStartState("Patrol");
        fsm.Init();
    }

    void Update()
    {
        fsm.OnLogic(); // 매 프레임 현재 활성화된 계층의 상태 로직 실행
    }
}
```
