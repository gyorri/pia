# PIA v0.3.47 — 포스타입 조회수 기록

## 먼저 확인
- 대상: 올드파슨팸 @sophia. 기존 위키/X 자료와 분리된 추가 테이블입니다.
- 초기 데이터는 비어 있습니다. 이전의 시리즈별 추정 합계를 개별 게시물 조회수로 만들지 않았습니다.
- 포스타입 이용약관(https://www.postype.com/tos)은 사전 승인 없는 자동화 이용을 제한합니다. 승인된 조회수 제공처가 아직 확인되지 않았으므로 직접 자동 수집하는 크롤러는 포함하지 않습니다.
- 현재 가능한 것은 직접 확보한 공개 목록을 CSV/TSV로 등록하고 비교하는 기능입니다. 오후 11:59 Worker는 승인된 JSON 제공처가 연결된 뒤에만 실제 데이터를 저장합니다.

## 설치: 기존 Cloudflare Pages 유지
1. 운영 D1의 백업을 먼저 확보합니다. 기존 DB를 새로 만들거나 schema.sql을 재실행하지 않습니다.
2. Cloudflare Dashboard → Storage & Databases → D1 → 기존 PIA DB → Console에서 `migration-v0.3.47-postype.sql` 내용 전체를 실행합니다. 추가 테이블만 생성하며 재실행 가능합니다.
3. ZIP의 루트에 있는 파일들을 기존 GitHub 저장소의 동일 경로에 덮어씁니다. 운영 저장소가 첨부본 이후 변경됐다면 변경 파일만 비교하여 적용합니다. 기존 DB/KV/비밀번호 및 Pages 출력 폴더(public) 설정은 그대로 유지합니다.
4. 커밋 후 Pages 배포 완료, 홈페이지 강력 새로고침(Ctrl+Shift+R). 위키 왼쪽 메뉴 '포스타입 조회수 기록' 확인. `public/_routes.json`은 모든 경로에 기존 입장 게이트를 적용하기 위해 포함했습니다.
5. 입장한 상태에서 조회수 기록 메뉴 열기 → CSV 양식 다운로드 → URL, 제목, 조회수, 시리즈 입력 → 업로드 또는 엑셀에서 복사/붙여넣기 → 관측 날짜 확인 → 저장. 401개 전체를 확보한 경우에만 전체 목록 체크. 서로 다른 날짜의 기록을 저장하면 차이가 나타납니다. 축약 값은 '약' 표시. 전일 미기록/누락은 0으로 간주하지 않습니다. 과거 날짜 등록 시 실제 관측 날짜만 넣으세요. 저장 시간은 별도 기록됩니다.
6. 같은 날짜를 다시 등록할 때는 전체 목록 교체를 명시적으로 선택해야 합니다. 기존 날짜의 모든 행을 교체하므로 부분 목록으로 덮어쓰지 마세요. 비교 CSV 다운로드로 백업할 수 있습니다.

## 오후 11:59 자동 실행 (승인된 데이터 제공처 필요)
Cloudflare Pages와 별도로 Worker를 배포해야 합니다. 파일 업로드만으로 자동 실행되지 않습니다. 아래는 승인된 제공처와 권한을 확보했을 때의 절차입니다.

1. `postype-worker/wrangler.example.toml`을 같은 폴더의 `wrangler.toml`로 복사하고 기존 PIA D1 이름/ID를 넣습니다. `POSTYPE_SOURCE_APPROVED`를 `yes`로 설정하는 것은 자동화 사용을 승인받은 후에만 합니다.
2. 저장소 루트에서 `npx wrangler login` 후 `npx wrangler secret put POSTYPE_APPROVED_FEED_URL --config postype-worker/wrangler.toml`로 승인된 HTTPS JSON 피드 URL을 설정합니다. 인증이 필요한 경우 `POSTYPE_FEED_TOKEN`도 같은 방식으로 설정합니다.
3. `npx wrangler deploy --config postype-worker/wrangler.toml` 실행. 트리거가 `59 14 * * *`(UTC 14:59 = 한국 오후 11:59)인지 확인합니다. Worker는 외부 HTTP 공개 엔드포인트를 제공하지 않습니다.
4. 피드는 다음 계약을 충족해야 합니다(아래 숫자와 URL은 형식 예시이며 실제 데이터 아님). Worker는 날짜 일치와 전체 목록 플래그를 검증하지만 제공처의 정확성과 완전성은 제공처가 보장해야 합니다.

```json
{"day":"2026-11-30","complete":true,"rows":[{"url":"https://www.postype.com/@sophia/post/123","title":"예시","series":"예시 시리즈","views":1234,"approximate":false}]}
```

자동 실행은 예약일의 이른 기록만 전체 목록으로 갱신합니다. 예약 시각 이후 저장된 기록 및 과거 날짜는 보존하고, 수집·저장 오류 시 기존 기록을 유지합니다. 오류나 승인된 제공처 미설정은 집계 실행 이력에 표시됩니다. 자동 수집 미설정 상태에서는 예약 Worker 배포 자체가 필요하지 않습니다. 오후 11:59 작업의 실행 시간 지연 가능성 및 무료 플랜 한도를 고려하여 실제 배포 후 첫 실행을 확인해야 합니다.

## 테스트 및 변경 범위
- 신규: postype-store.mjs, postype.js, postype HTML/CSS/JS, 마이그레이션, Worker, 테스트.
- 수정: 공통 middleware(인증 후 신규 API 연결), wiki.js(메뉴 링크), index.html(캐시 버전), package.json(버전).
- `node tests/postype.test.mjs` (Node 22 이상, SQLite로 D1 동작 모사).
- 실제 Cloudflare 계정에 배포하거나 외부 제공처에 접속하지 않았습니다. 로컬 검증과 실제 서비스 검증은 별개입니다.
- 기존 첨부본의 review-quick-duplicate 테스트 실패는 이번 기능과 무관하게 재현됩니다. 기존 `_routes.json` 누락에 따른 wiki 테스트 실패는 파일을 추가하여 해결했습니다.

## 활동 목록 JSON 연동 추가 (v0.3.48 보완)
- 확인된 응답: `/api/v2/channel/1293795/activity/all?page=1&size=12`, `content[].feedItem.viewCount`, `totalPages`, `number`. 페이지 번호는 0부터 시작합니다.
- 저장한 JSON 페이지 하나 또는 같은 시점의 모든 페이지 응답을 JSON 배열로 묶어 조회수 목록 등록에서 불러올 수 있습니다. 부분 페이지는 전체 체크를 해제해야 합니다. 게시물 본문, 댓글 내용 및 로그인 쿠키는 저장하지 않습니다.
- 자동 호출은 기본 비활성화입니다. 포스타입의 사전 승인을 얻은 경우에만 Worker 설정에서 `POSTYPE_SOURCE_APPROVED = "yes"` 및 `POSTYPE_SOURCE_MODE = "activity"`를 설정하고 기존 D1 바인딩으로 배포하세요. 이 모드는 별도 피드 URL이나 인증 쿠키를 요구하지 않습니다. 승인 범위의 요청 제한을 준수해야 합니다.
- 매 실행 시 0부터 마지막 페이지까지 순차 요청하고 공개 POST 및 대상 채널만 저장합니다. 페이지 수 변경, 중복 ID, 요청 오류, 전체 목록 누락은 실패 처리하며 기존 기록을 보존합니다. 실행당 최대 45페이지로 제한합니다. 한도를 넘으면 실패하며 재설계가 필요합니다. 목록 변화로 인한 누락을 완전히 배제할 수는 없습니다.
- 기존 v0.3.47 DB 스키마를 그대로 사용합니다. 좋아요/댓글은 응답에 있지만 이 버전은 조회수만 기록합니다.
- 실제 자동 호출·Cloudflare 배포는 테스트하지 않았으며, 합성 응답으로 파서와 요청 순서를 테스트했습니다.
