# PIA 포스타입 집계 원본 보존 패치

기준: 이전 pia-postype-cron-2359.zip 및 대시보드용 TXT 두 개. 기존 페이지와 날짜별 통계, 권한, 바인딩, Cron은 변경하지 않습니다.

## 적용 순서 (명령어 불필요)
1. 기존 공용 PIA D1 데이터베이스를 백업하고, 대시보드의 D1 Console에서 `migration-postype-snapshot-archive.sql`을 실행합니다. 이 SQL은 보관 테이블 1개와 인덱스 1개를 추가하고, 남아 있는 두 채널의 날짜별 게시물 기록을 복사합니다. 이전 테이블의 내용은 변경하지 않습니다. 재실행 가능하며, 콘솔이 여러 문장을 한 번에 처리하지 못하면 세미콜론 단위(총 4개 SQL 문장)로 차례대로 실행합니다. 대규모 기존 DB라면 D1 사용량과 백필 소요량을 확인하세요.
2. GitHub 패치 ZIP의 파일을 기존 저장소의 동일 경로에 반영합니다. 특히 `functions/_utils/postype-store.mjs`와 `functions/_utils/postype-test-store.mjs`가 수동 전체 집계/파일 등록에 필수입니다. 마이그레이션, 테스트, README는 저장소 관리용이며 GitHub에 올려도 됩니다. Pages 배포 완료를 확인합니다.
3. Cloudflare의 기존 `pia-postype-tracker` 코드 편집기에서 새 `pia-postype-tracker-archive.txt`의 내용 전체로 교체하고 배포합니다. `pia-postype-test-tracker`도 새 `pia-postype-test-tracker-archive.txt`로 교체하고 배포합니다. 기존 바인딩/변수/Secret/Cron은 그대로 유지합니다. Cron은 기존 `59 14 * * *` (23:59 KST) 하나씩입니다. 이미 예약된 시간이 가까우면 집계 중에는 교체하지 않습니다.
4. 홈페이지의 두 채널에서 '지금 전체 집계'를 각각 두 번 실행(허용된 수집 범위에서)한 후 다음 확인 SQL을 D1 Console에서 실행합니다.

```sql
SELECT channel, day, captured_at, source, COUNT(*) AS posts, SUM(views) AS total_views
FROM postype_snapshot_archive
GROUP BY channel, snapshot_id, day, captured_at, source
ORDER BY captured_at DESC LIMIT 20;
```

같은 날짜에 여러 행이 표시되면 원본이 보존된 것입니다. captured_at은 UTC로 저장합니다. 화면의 기존 일별 통계는 마지막 성공 저장값만 계속 사용합니다. 기존 부분 목록 수동 등록 방식과 명시적 교체 확인은 그대로 유지합니다. 실패 또는 충돌한 수집은 성공 스냅샷으로 기록하지 않고 기존 실행 이력에 남깁니다. DB 자체가 실패하면 로그 기록도 불가능할 수 있습니다.

## 저장 구조
`postype_snapshot_archive`: channel, snapshot_id, day, captured_at, source, complete, note, post_id, title, url, series, views, approximate. 한 집계의 게시물들이 같은 snapshot_id로 그룹화됩니다. 조회수는 각 게시물의 누적값이며 집계끼리 합산하지 않습니다. 기존 일별 테이블은 마지막 성공값을 표시하기 위한 복사본으로 사용합니다. 원본은 자동 삭제하지 않습니다. DB 사용량은 집계 횟수와 게시물 수에 따라 증가합니다.

신규 보관 기록 및 일별 통계 저장은 하나의 D1 batch로 처리합니다. 오류 발생 시 둘 다 롤백됩니다. 배포 중 구버전에서 생성된 마지막 기록도 다음 새 코드 저장 시 누락 여부를 확인해 복사합니다. 이미 과거에 덮어쓰여 사라진 시간대별 기록은 복원할 수 없습니다. 실제 포스타입 수집이나 Cloudflare 운영 계정 배포는 확인하지 않았습니다.

## 로컬 검증
`node --test tests/postype*.test.mjs` (Node 22+, SQLite 모의 D1): 두 채널 보관, 중복 날짜 거절, 기존 백필 재실행, 수동 및 예약 집계, 실패/롤백, 채널 분리, 동일 시각 집계 ID 분리, 일별 최종값 확인. 전체 테스트에서 기존 review-quick-duplicate.test.cjs 실패 1건이 남아 있으며 포스타입 패치와 무관합니다.
