# 포스타입 조회수 비교 테스트 (R53-TEST)

대상: 진셩붐은온다 · https://www.postype.com/@junjinfan
기존 @sophia 기록 페이지와 데이터는 유지하며, 두 예약 Worker의 시간을 오후 11:59로 통일합니다. 신규 페이지 `/postype-test.html`과 API `/api/postype-test`는 `postype_test_days`, `postype_test_observations`, `postype_test_runs`만 사용합니다. 기존과 동일한 날짜 및 게시물 ID라도 서로 영향을 주지 않습니다. 새 페이지는 빈 기록에서 시작합니다.

## 설치 순서
1. 운영 D1 백업을 확보합니다. 기존 D1 콘솔에서 `migration-v0.3.53-postype-test.sql` 전체를 실행합니다. 기존 `schema.sql`을 재실행하거나 DB를 초기화하지 않습니다. 새 마이그레이션은 재실행 가능합니다.
2. ZIP의 `pia-main` 내부 파일을 기존 GitHub 저장소의 동일 경로에 반영합니다. 운영 저장소가 첨부본 이후 바뀌었다면 아래 변경 파일만 병합합니다. 기존 Cloudflare Pages D1/KV/입장 비밀번호 설정은 유지합니다.
3. Pages 배포 후 Ctrl+Shift+R. 위키 좌측 메뉴 `포스타입 조회수 (비교 테스트)`를 엽니다. 기존 조회수 페이지의 상단 `비교 테스트` 링크로도 이동할 수 있습니다.
4. CSV/TSV 수동 등록은 즉시 가능하며 `https://www.postype.com/@junjinfan/post/게시물ID` 형식만 허용합니다. `@sophia` URL은 거부합니다. 기준 날짜와 전체/부분 여부는 직접 확인합니다.

## 지금 전체 집계 / JSON 등록에 필요한 한 번의 설정
- 공개 채널 페이지에서 채널명은 확인했으나 숫자 채널 ID는 확인하지 못했습니다. 기존 @sophia의 ID를 재사용하지 않습니다.
- 브라우저에서 https://www.postype.com/@junjinfan 을 열고 F12 → Network(네트워크) → Fetch/XHR → `activity/all`로 필터 → 새로고침하거나 활동 탭을 선택합니다. 요청 URL에 `/api/v2/channel/<숫자>/activity/all`이 표시되면 해당 숫자를 확인합니다. 반드시 새 채널 페이지의 요청인지 확인하세요. 요청이 보이지 않으면 숫자를 임의로 입력하지 마세요. 쿠키/인증 헤더/토큰은 필요하지 않습니다.
- Cloudflare Pages → 해당 프로젝트 → Settings → Variables and Secrets (환경변수) → Production에 `POSTYPE_TEST_CHANNEL_ID`를 일반 텍스트 변수로 추가하고 확인한 숫자를 입력한 후 재배포합니다. 환경에 따라 메뉴 명칭은 다를 수 있습니다.
- 신규 페이지의 `지금 전체 집계` 버튼이 활성화됩니다. 승인된 이용 범위에서만 실행하세요. 오늘 기록만 교체하며 이전 날짜는 유지하고, 실패 시 기존 기록을 보존합니다. 활동 JSON도 같은 채널 ID 설정 후 등록할 수 있습니다.
- 다른 채널 ID를 입력하면 정확한 데이터의 귀속을 보장할 수 없으므로 숫자 ID 확인이 필수입니다. 서버는 원본 채널 ID(1293795)를 거부하고, JSON의 공개 게시물이 설정 ID와 다른 경우 전체 처리를 실패시킵니다. 수동 CSV는 URL 형태를 검증하며 실제 게시물의 소속 여부를 원격 검증하지는 않습니다.

## 오후 11:59 예약 실행
기존 Worker도 동일한 시간으로 변경합니다. 별도 `postype-test-worker`가 포함되어 있으나 자동 배포되지는 않습니다. 포스타입의 자동화 승인 범위와 제공처를 확보한 후에만 `postype-test-worker/wrangler.example.toml`을 `wrangler.toml`로 복사하고 기존 D1 ID/이름을 설정합니다. `POSTYPE_TEST_SOURCE_APPROVED = "yes"`, 활동 모드라면 `POSTYPE_TEST_SOURCE_MODE = "activity"`와 확인한 `POSTYPE_TEST_CHANNEL_ID`를 설정합니다. 승인된 JSON 피드 모드라면 `POSTYPE_TEST_APPROVED_FEED_URL` 및 필요한 경우 `POSTYPE_TEST_FEED_TOKEN`을 별도 Worker secret으로 설정합니다. `npx wrangler deploy --config postype-test-worker/wrangler.toml`로 배포하고 한국 오후 11:59(UTC 14:59, `59 14 * * *`) 실행을 검증합니다. 예약일의 이른 기록만 갱신하고, 예약 시각 이후 저장된 기록과 과거 기록은 보존합니다. 실패 시 기존 기록을 유지합니다. 실제 배포와 외부 데이터 호출은 수행하지 않았습니다.

## 변경 파일
- 신규: `migration-v0.3.53-postype-test.sql`, `functions/_utils/postype-test.js`, `functions/_utils/postype-test-store.mjs`, `functions/_utils/postype-test-feed.mjs`, `public/postype-test.html`, `public/postype-test.mjs`, `public/postype-test-feed.mjs`, `postype-test-worker/`, `tests/postype-test-channel.test.mjs`, 이 안내문.
- 수정: `functions/_middleware.js`, `public/wiki.js`, `public/index.html`, `public/postype.html` (링크 및 캐시 버전).
- 기존 UI와 CSS는 유지하며 예약 시간 안내와 당일 자동 갱신 보호 로직을 수정했습니다.
- 검증: Node 22의 SQLite D1 모사 테스트에서 원본/테스트 격리, 같은 날짜·ID의 독립 저장, 다른 채널 URL 차단, 오류 시 기존 기록 보존, 전일 비교, 인증 및 예약 로그 격리를 확인합니다. 테스트용 숫자 ID와 조회수는 합성 데이터입니다.
