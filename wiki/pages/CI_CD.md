---
title: CI/CD
icon: 6️⃣
notion: 407438ea171f815aa9e8dbb35b06bf33
source: [9일차](https://app.notion.com/p/3d1438ea171f80418c2cdde32206e2bc)
---

# 개요

- 소프트웨어 개발 과정에서 코드 통합부터 테스트, 배포까지의 수동 작업을 자동화하여 개발 주기를 단축하고 품질을 유지하는 프로세스이다.
- { Push → CI → CD } 순서로 진행된다.

# CI (지속적 통합, Continuous Integration)

- 여러 개발자가 작성한 코드 변경 사항을 중앙 저장소에 자주 통합하고 자동으로 검증하는 과정이다.
- { 코드 구문 검사, 자동 빌드, [1. 단위 테스트 (Unit Test)](https://app.notion.com/p/ac6438ea171f82c28ee78119038ddc3f) 실행, [2. 통합 테스트 (Integration Test)](https://app.notion.com/p/ac6438ea171f82c28ee78119038ddc3f) 실행 }등의 작업을 진행한다.
- 코드 충돌을 방지하고 버그를 개발 초기에 발견하는 효과가 있다.

# CD (지속적 제공 및 배포, Continuous Delivery / Deployment)

- CI를 통과한 코드를 배포 전 단계까지 자동으로 전달하며, 최종 운영 배포는 클릭 한 번으로 수행한다.
- CI 과정과 검증을 통과한 코드를 수동 승인 없이 실제 운영 환경까지 자동으로 배포한다.
- 수동 배포 작업의 실수를 줄이고 사용자에게 빠르게 기능을 제공하는 효과가 있다.
