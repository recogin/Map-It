# Map-It — 세션 분리 셋업 기록 (2026-10-01, 자동화만 분리하는 쪽으로 수정)

> **2026-10-02 재통합 — 이 문서는 기록용.** 자동화 worktree(`../Map-It-automation`,
> `automation` 브랜치)도 제거하고 전부 main 단일 폴더에서 작업함. 실제 작업이
> 스키마↔D1↔Worker처럼 역할 경계를 계속 넘었고, 크론이 main 기준이라 어차피 바로
> merge해야 해서 분리 이득보다 마찰(매번 rebase, 로컬 전용 문서·venv가 main
> 폴더에만 있음, CLAUDE.md 사본 불일치)이 컸음. 현재 규칙은 루트 `CLAUDE.md`
> "세션 구조" 절.

클로드 코드를 역할별 세션으로 나눠 운영하기 위한 셋업 기록. 처음엔
프론트엔드/백엔드(배포)/백엔드(로컬·자동화) 3개를 전부 별도 worktree·브랜치로
쪼갰는데, 프론트-백엔드는 건드리는 파일이 거의 안 겹치는데도 분리하니 그동안
하던 실시간 조율("대화하면서 구현")이 끊어지는 손해가 더 커서 되돌림. 반면
자동화는 `core/schema.py`·`deploy/schema.sql`처럼 백엔드와 실제로 겹치는
파일이 있고 작업 방식도 독립적이라 분리 효과가 더 커서 그대로 유지함.

## 현재 구조

| 역할 | 작업 위치 | 브랜치 |
| --- | --- | --- |
| 프론트엔드 | 이 폴더(`Map-It/`)의 `frontend/` | main |
| 백엔드(배포) | 이 폴더(`Map-It/`)의 `api/`, `deploy/` | main |
| 백엔드(로컬·자동화) | `../Map-It-automation` | automation |

역할별 세부 규칙은 각자의 CLAUDE.md(`frontend/CLAUDE.md`, `api/CLAUDE.md`,
`deploy/CLAUDE.md`, `scripts/CLAUDE.md`, 공유 영역 `core/CLAUDE.md`) 참고.

## 정리 작업 — frontend/backend worktree 제거

`Map-It-frontend`, `Map-It-backend` 두 worktree는 만든 뒤 커밋이 하나도 없는
상태(브랜치가 main과 같은 커밋을 가리킴)라 지우는 데 비용이 안 듦. 터미널이나
평소 쓰던 클로드 코드 세션에서:

```bash
cd C:\Users\jeong\Map-It
git worktree remove ../Map-It-frontend
git worktree remove ../Map-It-backend
git branch -d frontend
git branch -d backend
```

`git worktree remove`가 "contains modified or untracked files"로 실패하면
(보통 `.env`·`node_modules`·venv는 gitignore돼 있어서 안 걸리지만, 혹시
gitignore 안 된 파일을 더 넣어놨다면 걸릴 수 있음) `--force`를 붙이거나,
해당 폴더를 탐색기에서 직접 지운 뒤 `git worktree prune`으로 git 쪽 기록만
정리하면 됨.

지운 뒤부터 프론트엔드·백엔드(배포) 세션은 다시 이 폴더(`Map-It/`, main)에서
시작하면 됨 — 전에 하던 방식 그대로.

## 유지 — 자동화 worktree

`../Map-It-automation`(automation 브랜치)은 이미 env 복사·의존성 설치까지
끝난 상태라 그대로 사용. 자동화 담당 세션은 앞으로 새 작업을 이 폴더에서
시작할 것 — 지금까지 이 폴더(`Map-It/`)에서 셋업 작업(0~2번)을 했던 건
괜찮지만, 그건 일회성 셋업이었고 이후의 실제 작업(수집 스크립트·크론 수정 등)은
`Map-It-automation`으로 옮겨서 할 것.

자동화 쪽 작업은 "다 끝나고 한번에 합치기"가 아니라 작은 단위로 끝날 때마다
`automation` → main merge·push할 것 — GitHub Actions의 두 크론
(`ingest.yml`, `ingest-portal-seminars.yml`)이 항상 main에 있는 워크플로
파일 내용으로만 실행되기 때문에, merge 전까지는 아무리 고쳐도 실제 크론에
반영 안 됨(`scripts/CLAUDE.md` 참고).

## 반영 완료 (과거 이력 — 2026-10-01, 수정 전)

- 루트 `CLAUDE.md` 정리 — Day별 다이어리는 `docs/PROJECT_LOG.md`로만 남기고,
  역할 공통 제약·세션 구조표만 남김
- `frontend/CLAUDE.md`, `api/CLAUDE.md`, `deploy/CLAUDE.md`, `core/CLAUDE.md`,
  `scripts/CLAUDE.md` 신설 — 각 세션이 자기 디렉토리에서 작업하면 자동으로
  같이 로드됨(이 구조는 worktree 여부와 무관하게 그대로 유효함)
- 이후 git add·commit·push(0번), worktree·브랜치 3개 생성(1번), env 복사·
  의존성 설치(2번)까지 완료. 이번 수정으로 프론트/백엔드 worktree만 제거.

## 참고

- 브랜치 이름은 기능 브랜치(`feat/...`)가 아니라 역할을 길게 유지하는
  롱리브드 브랜치라 `automation`처럼 역할 이름 그대로 씀. 예전에 클로드
  코드가 자동 생성한 `claude/infallible-cerf-2cf8db` 브랜치는 이번 구조와
  무관한 과거 실험 흔적 — 정리해도 됨.
- `core/`는 백엔드(배포)·자동화 둘 다 건드리는 공유 영역이라 worktree로
  분리해도 역할이 완전히 분리되진 않음 — `core/CLAUDE.md`의 공지 규칙으로
  보완함.
