# Map-It — 세션 분리 셋업 기록 (2026-10-01)

클로드 코드를 프론트엔드/백엔드(배포)/백엔드(로컬·자동화) 3개 역할 세션으로
나눠 운영하기 위한 셋업 기록. 한 번 해두면 다시 볼 일은 적지만, 재현하거나
역할을 더 늘릴 때 참고용.

## 반영 완료 (Claude가 main에 직접 커밋함, 2026-10-01)

- 루트 `CLAUDE.md` 정리 — Day별 다이어리는 `docs/PROJECT_LOG.md`로만 남기고,
  역할 공통 제약·세션 구조표만 남김
- `frontend/CLAUDE.md`, `api/CLAUDE.md`, `deploy/CLAUDE.md`, `core/CLAUDE.md`,
  `scripts/CLAUDE.md` 신설 — 각 세션이 자기 디렉토리에서 작업하면 자동으로
  같이 로드됨

## 추가 반영 완료 (2026-10-01, 자동화 세션이 수행)

- **`CLAUDE.md`가 `.gitignore`에 걸려 있어서(232번째 줄, `f4b51a4` 커밋에서
  의도적으로 추적 해제) `git worktree add`로는 세 worktree 어디에도 안
  들어가 있었음** — "반영 완료" 절의 "Claude가 main에 직접 커밋함"은 착오임,
  실제로는 커밋된 적 없는 로컬 파일. 그래서 각 worktree에서 새 세션을 띄워도
  역할별 지침이 전혀 안 실렸을 것. `.env`처럼 수동 복사가 원래부터 필요했던
  파일 — 아래처럼 전부 복사함:
  - `Map-It-frontend/CLAUDE.md`(루트), `Map-It-frontend/frontend/CLAUDE.md`
  - `Map-It-backend/CLAUDE.md`(루트), `api/CLAUDE.md`, `deploy/CLAUDE.md`, `core/CLAUDE.md`
  - `Map-It-automation/CLAUDE.md`(루트), `core/CLAUDE.md`, `scripts/CLAUDE.md`
  - 본문이 바뀌면 그때마다 다시 복사해야 함 — git이 추적을 안 해서 자동
    동기화가 안 됨. 당장은 방금 작업으로 전부 최신이지만, 다음에 루트나
    역할별 `CLAUDE.md`를 고치면 이 동기화를 다시 해야 한다는 점 기억할 것.
- `.env` 복사 — `Map-It-backend/.env`, `Map-It-automation/.env`는 루트 `.env`
  그대로, `Map-It-frontend/frontend/.env`는 `frontend/.env` 그대로 복사함.
- 의존성 설치 — `Map-It-frontend/frontend`에 `npm install` 실행함(58 패키지,
  `node_modules`는 git에 안 올라가서 worktree마다 따로 필요). 백엔드/자동화는
  기존 `C:\Users\jeong\Map-It\venv`를 그대로 공유해서 씀(요구사항 아직
  안 갈라져서 새로 안 만듦) — 각 worktree에서
  `C:\Users\jeong\Map-It\venv\Scripts\activate`로 활성화하면 됨.
- 자동화 세션 커밋·푸시 권한 — 프론트/백엔드(배포)와 동일하게 부여함,
  `scripts/CLAUDE.md` 권한 절에 반영함.
- **아직 안 한 것(사람이 직접 해야 함)** — 각 worktree 폴더에서 새 클로드 코드
  세션 띄우기(4번). 터미널/IDE 창을 열어서 하는 작업이라 자동화 세션이 대신
  못 함.

## 인지님이 직접 하거나, 클로드 코드 세션에 시켜야 하는 것

이 레포의 Claude 세션들은 노트북 로컬 셸에 접근할 수 있으니, 아래 명령은
터미널에서 직접 치거나 평소 쓰던 클로드 코드 세션에 "이 명령어 실행해줘"로
시키면 됨.

**1) worktree·브랜치 생성**

```bash
cd C:\Users\jeong\Map-It
git worktree add ../Map-It-frontend -b frontend
git worktree add ../Map-It-backend -b backend
git worktree add ../Map-It-automation -b automation
```

**2) 각 worktree에 환경 파일 복사** — `.env`는 git에 안 올라가서 worktree마다
따로 없음.

- `Map-It-frontend/frontend/.env` ← 기존 `frontend/.env` 복사
- `Map-It-backend/.env` ← 기존 `.env` 복사
- `Map-It-automation/.env` ← 기존 `.env` 복사 (Dooray/Gmail 관련 키도 필요하면 포함)

**3) 각 worktree에 의존성 설치**

- `Map-It-frontend`: `cd frontend && npm install`
- `Map-It-backend`, `Map-It-automation`: 가상환경 새로 만들고
  `pip install -r requirements.txt` — 또는 기존 `venv`를 세 worktree가
  경로만 가리켜서 같이 써도 무방(파이썬 의존성은 역할 간에 거의 겹침)

**4) 세 개의 클로드 코드 세션을 각 worktree 폴더에서 새로 시작**

- `Map-It-frontend` → 프론트엔드 세션
- `Map-It-backend` → 백엔드(배포) 세션
- `Map-It-automation` → 백엔드(로컬·자동화) 세션

기존에 쓰던 `Map-It/`(main) 폴더는 통합용으로 비워두고, 여기서 새 세션을
띄우지 않음 — 세 역할을 main에 합칠 때만 사용.

**5) 자동화 세션 커밋·푸시 권한 결정**

프론트/백엔드(배포)처럼 "검증된 단위 작업은 허락 없이 커밋·푸시" 권한을
자동화 세션에도 줄지 정해서 `scripts/CLAUDE.md`의 권한 절에 반영 필요 —
지금은 비워둔 상태.

## 참고

- 브랜치 이름은 기능 브랜치(`feat/...`)가 아니라 역할을 길게 유지하는
  롱리브드 브랜치라 `frontend`/`backend`/`automation`처럼 역할 이름 그대로
  씀. 예전에 클로드 코드가 자동 생성한 `claude/infallible-cerf-2cf8db`
  브랜치는 이번 구조와 무관한 과거 실험 흔적 — 정리해도 됨.
- `core/`는 백엔드(배포)·자동화 둘 다 건드리는 공유 영역이라 worktree로도
  역할이 완전히 분리되진 않음 — `core/CLAUDE.md`의 공지 규칙으로 보완함.
