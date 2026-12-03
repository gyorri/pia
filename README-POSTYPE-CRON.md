# 포스타입 양쪽 채널 매일 23:59 KST 집계 패치

## 변경 요약
- 기존 `pia-postype-daily` (@sophia)와 비교 테스트 `pia-postype-test-daily` (@junjinfan)의 예약을 모두 `59 14 * * *`로 변경합니다. 14:59 UTC + 9시간 = 23:59 KST입니다.
- 예약일은 이벤트의 `scheduledTime`으로 계산합니다. 실행 또는 저장이 자정을 넘겨도 예약한 당일에 저장하며, 실제 저장 시각은 `captured_at`에 그대로 기록합니다.
- 같은 날짜에 예약 시각 전에 저장한 기록이 있으면 전체 목록 수집 성공 후 해당 날짜만 갱신합니다. 예약 시각 이후 저장한 기록은 덮어쓰지 않습니다. 수집 실패, 검증 실패, 동시 저장 충돌 시 기존 기록을 보존합니다. 과거 날짜 일괄 수정이나 초기화는 하지 않습니다.
- 두 채널의 테이블, 실행 로그, 권한 설정은 분리 유지합니다. 기존 수동 전체 집계 및 CSV 기능은 그대로입니다. 새로운 DB 마이그레이션은 없습니다. 단, 비교 테스트가 아직 설치되지 않았다면 기존 `migration-v0.3.53-postype-test.sql`을 한 번 적용해야 합니다.

## 적용 순서
1. 기존 DB를 백업하고, ZIP의 `pia-main/` 안 파일을 기존 GitHub 저장소의 같은 경로에 반영합니다. 첨부본 이후의 변경을 덮어쓰지 않도록 변경 파일 목록을 참고합니다. Pages 배포와 Worker 배포는 별개입니다.
2. 기존 Worker를 Wrangler로 관리한다면 실제 `postype-worker/wrangler.toml`의 `[triggers]` 아래 `crons`를 `['59 14 * * *']`로 변경합니다. 실제 파일이 없다면 `wrangler.example.toml`을 복사하되 기존 운영 Worker 이름, 기존 DB 이름/ID, 승인 여부, 피드 모드 및 기타 운영 설정을 그대로 사용합니다. 기존 이름이 예시와 다르면 실제 이름을 유지합니다. 기존 Secret을 삭제하거나 재발급할 필요는 없습니다.
3. 비교 테스트 Worker를 아직 배포하지 않았다면 `postype-test-worker/wrangler.example.toml`을 같은 폴더의 `wrangler.toml`로 복사합니다. 기존 PIA D1 이름/ID와 바인딩 `DB`를 지정합니다. 포스타입 자동화 승인 범위에서 activity 모드를 사용할 경우 아래 값을 설정합니다. Pages의 환경변수가 Worker로 자동 전달되지 않으므로 별도로 설정해야 합니다.

```toml
[vars]
POSTYPE_TEST_SOURCE_APPROVED = "yes"
POSTYPE_TEST_SOURCE_MODE = "activity"
POSTYPE_TEST_CHANNEL_ID = "실제 확인한 비교 채널 숫자 ID"
```

승인된 JSON 피드 모드를 사용한다면 activity 대신 기존 README-POSTYPE-TEST.md의 피드 Secret 설정을 따릅니다. 자동화 승인 없이 승인 플래그를 활성화하지 않습니다. 채널 ID는 기존 Pages 환경변수에서 확인하여 복사합니다. 원본 ID 1293795를 비교 채널에 사용하지 않습니다.

4. 저장소 루트에서 각 Worker를 배포합니다(실제 운영 설정 파일을 준비한 후 실행).

```sh
npx wrangler login
npx wrangler deploy --config postype-worker/wrangler.toml
npx wrangler deploy --config postype-test-worker/wrangler.toml
```

5. Cloudflare → Workers & Pages → 각 Worker → Settings → Triggers → Cron Triggers에서 각각 `59 14 * * *` 하나만 있는지 확인합니다. Wrangler 관리형은 실제 설정 파일에서 수정하고 재배포하는 것이 원칙입니다. 대시보드 관리형은 수정된 Worker 코드도 배포하고 대시보드에서 기존 예약을 제거한 후 새 예약을 추가합니다. Cron만 바꾸면 기존 당일 기록 건너뛰기 로직은 그대로 남습니다.
6. 첫 예약 실행 후 두 조회수 페이지의 집계 실행 이력과 기준일/저장 시각을 각각 확인합니다. 자동화 승인 플래그가 `no`이거나 제공처가 없으면 기존대로 건너뜁니다.

## 변경 파일
- `postype-worker/index.mjs`, `postype-worker/wrangler.example.toml`
- `postype-test-worker/index.mjs`, `postype-test-worker/wrangler.example.toml`
- `functions/_utils/postype-store.mjs`, `functions/_utils/postype-test-store.mjs`
- `public/postype.html`, `public/postype-test.html`
- `tests/postype-cron.test.mjs` 및 README-POSTYPE*.md 안내문

## 검증 및 제한
- `node --test tests/postype*.test.mjs`: 두 채널 설정, 자정 이월, 피드/활동 모의 수집, 동일 날짜 갱신, 실패·동시 저장 보호, 채널 격리 테스트.
- Cloudflare의 예약은 UTC 기준이며, 예약 변경 전파에는 최대 15분 정도가 걸릴 수 있습니다. 공식 문서: https://developers.cloudflare.com/workers/configuration/cron-triggers/
- 예약은 23:59에 시작하는 목표 시각입니다. 분산 실행 지연과 페이지별 수집 시간 차이 때문에 모든 조회수를 정확히 동일한 초에 관측한다고 보장할 수 없습니다. 포스타입 마이페이지의 통계 집계 기준 및 포함 게시물 범위는 확인되지 않았으므로 완전히 같은 수치를 보장하지 않습니다.
- 실제 운영 계정, DB ID, 비교 채널 ID, 외부 조회수와 배포 상태는 확인하지 않았습니다. 운영 계정 배포는 별도로 필요합니다.
- 기존 시간대의 과거 기록은 수정하지 않습니다. 첫 전환일의 전일 대비 수치는 24시간 간격이 아닐 수 있습니다.
