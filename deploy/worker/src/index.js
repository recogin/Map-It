/**
 * Map-It — Cloudflare Worker
 * 읽기 API + 사용자 제보/제출/설문 + 관리 도구. Python/정규식 추출기는 로컬·
 * GitHub Actions(자동화 worktree)에 있고, 여기는 D1에서 읽고 소량의 쓰기만
 * 한다. docs/DEPLOYMENT.md
 *
 *   GET    /                          health
 *   GET    /markers                   활성 마커 + 끝난 지 3일 안 된 마커(ended: true, B8) (+ ended_reports 카운트)
 *                                     ?environment= 로 캠퍼스 필터(없으면 전부, 하위 호환). 각 줄에 environment 포함
 *   GET    /markers/search?q=         부분 일치 검색
 *   POST   /markers/:id/report        { kind: ended|moved|wrong, note? }
 *   POST   /feedback                  { message }
 *   POST   /admin/ingest              Bearer INGEST_SECRET — 로컬 push_to_d1.py / push_kapo_venues.py 전용
 *   GET    /admin/reports             Bearer — 현장 제보 조회 (pull_reports.py, /admin 페이지)
 *   GET    /admin/feedback            Bearer — 의견 조회
 *   GET    /admin/markers             Bearer — 전체 마커 조회(만료 무관, 결과 입력용). raw_text(원문) 포함, 공개 API엔 없음
 *   POST   /admin/markers/:id/resolve Bearer — 그 마커의 제보 전부 삭제 + location_changed 해제
 *   POST   /admin/markers/:id/result  Bearer — { result: kaist|postech|null } 경기 결과 설정(카포전 깃발)
 *   DELETE /admin/reports/:id         Bearer — 제보 1건만 삭제(moved 마지막 1건이면 location_changed도 해제)
 *   DELETE /admin/feedback/:id        Bearer — 의견 1건 삭제(처리완료)
 *   PATCH  /admin/markers/:id         Bearer — { title?, summary?, category?, daily_recurring?, zone_id?, zone_order?, food?, food_note?, room?, location_raw?, event_group_id?, date_start?, date_end?, time_start?, time_end? } 수정(고친 칸은 hand_edited_fields로 보호. date_end·time_end 고치면 is_multiday·expires_at도 같이 재계산)
 *   POST   /admin/markers/:id/reset-field Bearer — { field } 손댄 칸 하나를 hand_edited_fields에서 뺌(다음 수집 때 자동 값 복귀)
 *   POST   /admin/markers/:id/end     Bearer — 조기 종료 처리(expires_at을 지금으로, hand_edited_fields로 보호, B8)
 *   DELETE /admin/markers/:id         Bearer — 마커 1건 완전 삭제(제보도 같이 정리) — 스케줄
 *                                     구조 변경으로 natural_key가 아예 없어진 옛 마커 정리용
 *   POST   /survey/sus                { q1..q10: 1-5, affiliation, tlx_mental..tlx_frustration: 0-100, comment? }
 *                                     — SUS + Raw NASA-TLX 통합 설문(익명, 인증 불필요). docs/SURVEY_INSTRUMENT.md 참고
 *   GET    /admin/survey/sus          Bearer — SUS/TLX 원본 응답 + 평균 점수 조회
 *   DELETE /admin/survey/sus/:id      Bearer — 잘못 들어온 응답(테스트 등) 1건 삭제
 *   GET    /admin/active-users        Bearer — 최근 90초 내 GET /markers를 부른 client_hash 수(현재 접속자 근사치)
 *   GET    /admin/hourly-visits       Bearer — KST 시간대별 순방문자 수(그래프용)
 *   GET    /admin/visit-sources      Bearer — 채널(?ref=)별 순방문자·재방문자 수(2026-11-11, 1학년 대상 배포)
 *   DELETE /admin/visit-sources?ref= Bearer — 그 채널의 visit_source 행 전부 삭제(테스트 데이터 정리용, ref 필수)
 *   POST   /admin/purge-expired       Bearer — expires_at이 PURGE_GRACE_DAYS일 전보다 오래된 마커(+제보) 완전 삭제.
 *                                     수동 실행용 — 실제로는 scheduled()가 매일 자동 실행함(§PURGE_GRACE_DAYS)
 *   POST   /submissions               { text?, url?, email? } — 사용자 제출 큐(POST /analyze 복구,
 *                                     docs/IMPLEMENTATION.md §4-10). 인증 불필요. { token } 반환
 *   GET    /submissions/:token        공개 — 그 제출의 { status, result, created_at } 조회
 *   POST   /admin/submissions/claim   Bearer — pending 제출을 원자적으로 점유해 반환(?limit=1..50, 기본 50)
 *   GET    /admin/submissions/pending Bearer — lease가 없는 대기 중 제출 목록(구버전 처리기 호환)
 *   GET    /admin/submissions         Bearer — 최근 제출 전체(상태 무관, admin 페이지 모니터링용)
 *   POST   /admin/submissions/:id/result Bearer — { claim_token?, status: done|failed, result? } 처리 결과 반영
 *   DELETE /admin/submissions/:id     Bearer — 제출 1건 삭제(스팸/테스트 정리용)
 *   GET    /admin/buildings           Bearer — 건물 코드·이름·좌표(첫 입구, 없으면 중심) 목록. 직접 등록 화면용(B12)
 *   POST   /admin/markers             Bearer — { marker: {...}, submission_id? } 한 곳 직접 등록. submission_id
 *                                     있으면 그 제출을 done 처리(B12, docs/ADMIN_REDESIGN.md §4-3)
 *   PUT    /admin/zones/:zone_id      Bearer — 구간형 행사 만들기/통째로 바꾸기(그 zone_id의 줄을 전부 지우고 새로).
 *                                     { title, date_*, summary?, category?, points: [{lat,lng,label,...}] } (B12, §4-6)
 *   DELETE /admin/zones/:zone_id      Bearer — 그 구간의 마커 전부 삭제
 *   GET    /special-period            공개 — 활성 중인 특별 기간(축제 등) 배너/마커색.
 *                                     비활성이면 { active: false }만
 *   GET    /admin/special-period      Bearer — 현재 설정값 그대로(활성 무관, admin 편집용)
 *   POST   /admin/special-period      Bearer — { name, start_date, end_date, marker_color? } 설정
 *   DELETE /admin/special-period      Bearer — 설정 해제
 *   GET    /admin                     관리 웹 페이지 (데이터 호출은 위 Bearer 엔드포인트로)
 */

import { ADMIN_HTML } from "./admin.js";
import KAIST_BUILDINGS from "../../../maps/kaist/buildings.json";

// 일부러 "result"는 안 넣는다 — 스케줄 재업로드(push_kapo_venues.py 재실행)가
// 일어나도 admin이 넣어둔 경기 결과가 덮어써지지 않게, 그 컬럼은 /admin/markers/:id/result
// 로만 건드린다(§경기 결과).
const MARKER_COLS = [
  "natural_key", "environment", "title", "date_start", "date_end", "time_start", "time_end",
  "is_multiday", "building_code", "building_name", "room", "location_raw",
  "location_changed", "summary", "lat", "lng", "geocode_source", "source_url",
  "expires_at", "created_at", "updated_at", "raw_text", "image_url",
  "zone_id", "zone_order", "event_group_id",
];

// 종료된 행사는 사이트에서 내려간 뒤(=expires_at 지남)에도 이 유예기간 동안은
// DB에 남겨둔다 — 오탐/실수로 너무 이르게 사라진 걸 admin이 확인·복구할 시간
// (2026-09-30, "행사 종료 3일 뒤 완전 삭제" 정책). D1은 자체 time-travel
// 백업(기본 30일)도 있어서 그 안엔 실수로 지워도 되돌릴 여지가 있음.
//
// 2026-12-19 임시 상향(60일, 사용자 요청) — 학기말 프로젝트 영상 촬영 동안
// 12월 행사가 지도에서 지워지지 않게. 촬영 끝나면 사용자가 알려주는 대로
// 3으로 되돌릴 것(docs/OPEN_ITEMS.md에 기록).
const PURGE_GRACE_DAYS = 60;

async function purgeExpiredMarkers(env) {
  const cutoff = new Date(Date.now() - PURGE_GRACE_DAYS * 86400000).toISOString();
  const { results } = await env.DB
    .prepare(`SELECT id, natural_key FROM markers WHERE expires_at <= ?1`)
    .bind(cutoff)
    .all();
  const rows = results || [];
  if (rows.length === 0) return 0;
  const ids = rows.map((r) => r.id);
  const placeholders = ids.map((_, i) => `?${i + 1}`).join(",");
  await env.DB.batch([
    ...tombstoneStatements(env, rows, "purged"),
    env.DB.prepare(`DELETE FROM marker_reports WHERE marker_id IN (${placeholders})`).bind(...ids),
    env.DB.prepare(`DELETE FROM markers WHERE id IN (${placeholders})`).bind(...ids),
  ]);
  return ids.length;
}

function tombstoneStatements(env, rows, reason) {
  const now = new Date().toISOString();
  return rows
    .filter((r) => r.natural_key)
    .map((r) => env.DB
      .prepare(`INSERT OR REPLACE INTO marker_tombstones (natural_key, deleted_at, reason) VALUES (?1, ?2, ?3)`)
      .bind(r.natural_key, now, reason));
}

async function adminPurgeExpired(request, env, cors) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const purged = await purgeExpiredMarkers(env);
  return json({ purged, grace_days: PURGE_GRACE_DAYS }, 200, cors);
}

// 처리 끝난(done/failed) 제출은 마커보다 훨씬 덜 민감한 데이터라 유예 없이
// 넉넉하게(30일) 두고, scheduled()의 일일 정리에 얹는다 — pending은 절대
// 안 건드림(처리 전 데이터를 지우면 영영 반영 못 받음).
const SUBMISSION_RETENTION_DAYS = 30;

async function purgeOldSubmissions(env) {
  const cutoff = new Date(Date.now() - SUBMISSION_RETENTION_DAYS * 86400000).toISOString();
  const { meta } = await env.DB
    .prepare(`DELETE FROM submissions WHERE status != 'pending' AND created_at <= ?1`)
    .bind(cutoff)
    .run();
  return meta.changes || 0;
}

// GitHub Actions schedule 지연을 피하고 단일 예약 경로를 유지하기 위해
// Worker cron이 workflow_dispatch REST API를 호출한다.
const GITHUB_DISPATCH_CRONS = {
  "0 * * * *": "ingest.yml", // 매시 UTC — Dooray + 제출 큐
  "0 1 * * *": "ingest-portal-seminars.yml", // 10:00 KST — 공개 게시판 + 포털 세미나
};

async function dispatchWorkflow(env, file) {
  const resp = await fetch(
    `https://api.github.com/repos/recogin/Map-It/actions/workflows/${file}/dispatches`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.GITHUB_DISPATCH_TOKEN}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "mapit-worker-cron",
      },
      body: JSON.stringify({ ref: "main" }),
    },
  );
  if (resp.ok) console.log(`[dispatch] ${file} 트리거함`);
  else console.log(`[dispatch] ${file} 실패 ${resp.status} ${await resp.text()}`);
}

export default {
  // 매일 자동 실행(wrangler.jsonc의 triggers.crons) — 유예기간 지난 만료 마커,
  // 처리 끝난 지 오래된 제출을 물리적으로 지운다(03:00 KST 한 번). 나머지 cron
  // 시각은 GitHub 워크플로 dispatch 전용(GITHUB_DISPATCH_CRONS). 수동으로도
  // POST /admin/purge-expired로 마커 쪽만 같은 함수를 부를 수 있음.
  async scheduled(event, env, ctx) {
    const workflow = GITHUB_DISPATCH_CRONS[event.cron];
    if (workflow) {
      ctx.waitUntil(dispatchWorkflow(env, workflow));
      return;
    }
    ctx.waitUntil(
      Promise.all([
        purgeExpiredMarkers(env).then((n) => console.log(`[purge] 마커 ${n}건 삭제`)),
        purgeOldSubmissions(env).then((n) => console.log(`[purge] 제출 ${n}건 삭제`)),
      ]),
    );
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const { pathname } = url;
    const cors = corsHeaders(request, env);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    try {
      if (request.method === "GET" && pathname === "/") {
        return json({ status: "ok", service: "map-it-worker" }, 200, cors);
      }
      if (request.method === "GET" && pathname === "/admin") {
        // no-store — 이 페이지는 자주 바뀌는 개발자 도구라, 캐시된 옛 버전이 뜨면
        // (실제로 한 번 있었음: JS 문법 오류 고친 뒤에도 브라우저가 이전 버전을 계속
        // 보여줘서 "백엔드만 되고 프론트는 안 됨"처럼 보이는 문제가 있었다) 바로
        // 헷갈린다. 매번 최신 버전을 받게 강제한다.
        const html = ADMIN_HTML.replace("__KAKAO_JS_KEY__", env.KAKAO_JS_KEY || "");
        return new Response(html, {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
        });
      }
      if (request.method === "GET" && pathname === "/markers") {
        // 프론트가 이미 45초마다 이 엔드포인트를 폴링 중이라, 그 트래픽에 얹어서
        // "현재 접속자" 하트비트를 기록한다(§adminActiveUsers). 응답 지연 없이
        // 백그라운드로 — waitUntil이라 실패해도 /markers 응답엔 영향 없음.
        ctx.waitUntil(recordHeartbeat(env, request, normalizeRef(url.searchParams.get("ref"))));
        return await listMarkers(env, cors, null, url.searchParams.get("environment"));
      }
      if (request.method === "GET" && pathname === "/admin/active-users") {
        return await adminActiveUsers(request, env, cors);
      }
      if (request.method === "GET" && pathname === "/admin/hourly-visits") {
        return await adminHourlyVisits(request, env, cors);
      }
      if (request.method === "GET" && pathname === "/admin/visit-sources") {
        return await adminVisitSources(request, env, cors);
      }
      if (request.method === "DELETE" && pathname === "/admin/visit-sources") {
        return await adminDeleteVisitSources(request, env, cors, url.searchParams.get("ref"));
      }
      if (request.method === "POST" && pathname === "/admin/purge-expired") {
        return await adminPurgeExpired(request, env, cors);
      }
      if (request.method === "POST" && pathname === "/submissions") {
        return await postSubmission(request, env, cors);
      }
      const submissionTokenMatch = pathname.match(/^\/submissions\/([^/]+)$/);
      if (request.method === "GET" && submissionTokenMatch) {
        return await getSubmission(request, env, cors, submissionTokenMatch[1]);
      }
      if (request.method === "POST" && pathname === "/admin/submissions/claim") {
        return await adminClaimSubmissions(request, env, cors);
      }
      if (request.method === "GET" && pathname === "/admin/submissions/pending") {
        return await adminSubmissionsPending(request, env, cors);
      }
      if (request.method === "GET" && pathname === "/admin/submissions") {
        return await adminSubmissionsAll(request, env, cors);
      }
      const submissionResultMatch = pathname.match(/^\/admin\/submissions\/(\d+)\/result$/);
      if (request.method === "POST" && submissionResultMatch) {
        return await adminSubmissionResult(request, env, cors, Number(submissionResultMatch[1]));
      }
      if (request.method === "GET" && pathname === "/special-period") {
        return await getSpecialPeriod(request, env, cors);
      }
      if (request.method === "GET" && pathname === "/admin/special-period") {
        return await adminGetSpecialPeriod(request, env, cors);
      }
      if (request.method === "POST" && pathname === "/admin/special-period") {
        return await adminSetSpecialPeriod(request, env, cors);
      }
      if (request.method === "DELETE" && pathname === "/admin/special-period") {
        return await adminClearSpecialPeriod(request, env, cors);
      }
      if (request.method === "GET" && pathname === "/markers/search") {
        const q = (url.searchParams.get("q") || "").trim();
        if (!q) return json({ detail: "검색어(q)가 비어 있습니다." }, 400, cors);
        return await listMarkers(env, cors, q, url.searchParams.get("environment"));
      }
      const reportMatch = pathname.match(/^\/markers\/(\d+)\/report$/);
      if (request.method === "POST" && reportMatch) {
        return await postReport(request, env, cors, Number(reportMatch[1]));
      }
      if (request.method === "POST" && pathname === "/feedback") {
        return await postFeedback(request, env, cors);
      }
      if (request.method === "POST" && pathname === "/admin/ingest") {
        return await adminIngest(request, env, cors);
      }
      if (request.method === "GET" && (pathname === "/admin/reports" || pathname === "/admin/feedback")) {
        return await adminRead(request, env, cors, pathname === "/admin/reports" ? "reports" : "feedback");
      }
      if (request.method === "GET" && pathname === "/admin/markers") {
        return await adminListMarkers(request, env, cors);
      }
      const resolveMatch = pathname.match(/^\/admin\/markers\/(\d+)\/resolve$/);
      if (request.method === "POST" && resolveMatch) {
        return await adminResolveMarker(request, env, cors, Number(resolveMatch[1]));
      }
      const resetFieldMatch = pathname.match(/^\/admin\/markers\/(\d+)\/reset-field$/);
      if (request.method === "POST" && resetFieldMatch) {
        return await adminResetField(request, env, cors, Number(resetFieldMatch[1]));
      }
      const endMatch = pathname.match(/^\/admin\/markers\/(\d+)\/end$/);
      if (request.method === "POST" && endMatch) {
        return await adminEndMarker(request, env, cors, Number(endMatch[1]));
      }
      const resultMatch = pathname.match(/^\/admin\/markers\/(\d+)\/result$/);
      if (request.method === "POST" && resultMatch) {
        return await adminSetResult(request, env, cors, Number(resultMatch[1]));
      }
      const reportIdMatch = pathname.match(/^\/admin\/reports\/(\d+)$/);
      if (request.method === "DELETE" && reportIdMatch) {
        return await adminDeleteReport(request, env, cors, Number(reportIdMatch[1]));
      }
      const feedbackIdMatch = pathname.match(/^\/admin\/feedback\/(\d+)$/);
      if (request.method === "DELETE" && feedbackIdMatch) {
        return await adminDeleteRow(request, env, cors, "feedback", Number(feedbackIdMatch[1]));
      }
      const markerIdMatch = pathname.match(/^\/admin\/markers\/(\d+)$/);
      if (request.method === "DELETE" && markerIdMatch) {
        return await adminDeleteMarker(request, env, cors, Number(markerIdMatch[1]));
      }
      if (request.method === "PATCH" && markerIdMatch) {
        return await adminPatchMarker(request, env, cors, Number(markerIdMatch[1]));
      }
      if (request.method === "POST" && pathname === "/survey/sus") {
        return await postSusSurvey(request, env, cors);
      }
      if (request.method === "GET" && pathname === "/admin/survey/sus") {
        return await adminReadSus(request, env, cors);
      }
      const susIdMatch = pathname.match(/^\/admin\/survey\/sus\/(\d+)$/);
      if (request.method === "DELETE" && susIdMatch) {
        return await adminDeleteRow(request, env, cors, "sus_responses", Number(susIdMatch[1]));
      }
      const submissionIdMatch = pathname.match(/^\/admin\/submissions\/(\d+)$/);
      if (request.method === "DELETE" && submissionIdMatch) {
        return await adminDeleteRow(request, env, cors, "submissions", Number(submissionIdMatch[1]));
      }
      if (request.method === "GET" && pathname === "/admin/buildings") {
        return await adminListBuildings(request, env, cors);
      }
      if (request.method === "POST" && pathname === "/admin/markers") {
        return await adminCreateMarker(request, env, cors);
      }
      const zoneMatch = pathname.match(/^\/admin\/zones\/([^/]+)$/);
      if (request.method === "PUT" && zoneMatch) {
        return await adminPutZone(request, env, cors, zoneMatch[1]);
      }
      if (request.method === "DELETE" && zoneMatch) {
        return await adminDeleteZone(request, env, cors, zoneMatch[1]);
      }
      return json({ detail: "not found" }, 404, cors);
    } catch (err) {
      console.error(`[${pathname}] ${err.stack || err.message}`);
      // /admin/*은 인증된 호출자(우리)뿐이라 디버깅용으로 원문 노출, 공개
      // 엔드포인트는 DB 스키마 등 내부 정보가 새나가지 않게 일반 메시지만(보안 점검, 2026-10-12).
      const detail = pathname.startsWith("/admin") ? `서버 오류: ${err.message}` : "서버 오류가 발생했습니다.";
      return json({ detail }, 500, cors);
    }
  },
};

/* ---------- helpers ---------- */

function corsHeaders(request, env) {
  const allowed = (env.ALLOWED_ORIGIN || "*").split(",").map((s) => s.trim());
  const origin = request.headers.get("Origin") || "";
  const allow = allowed.includes("*") ? "*" : (allowed.includes(origin) ? origin : allowed[0] || "*");
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Vary": "Origin",
  };
}

function json(data, status, cors) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...cors },
  });
}

// 영구 키(INGEST_SECRET) 대신, 강의실 공용 컴퓨터처럼 영구 키를 입력하기 꺼려지는
// 자리에서 쓰는 기한부 임시 키. TEMP_ADMIN_SECRET·TEMP_ADMIN_EXPIRES(ISO) secret을
// 둘 다 넣어야 동작하고, 기한이 지나면 따로 지우지 않아도 자동으로 못 씀.
// 길이·내용을 한 글자씩 보고 바로 끝내는 === 비교는 비밀 길이·값에 따라 응답
// 시간이 미세하게 달라짐(타이밍 사이드채널). 실제 네트워크 지연 잡음 속에서
// 악용 난이도는 높지만, 공짜로 막을 수 있어서 상수 시간 비교로 바꿈(보안 점검, 2026-10-12).
function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function isAdmin(request, env) {
  const auth = request.headers.get("Authorization") || "";
  if (Boolean(env.INGEST_SECRET) && timingSafeEqual(auth, `Bearer ${env.INGEST_SECRET}`)) return true;
  if (
    env.TEMP_ADMIN_SECRET &&
    env.TEMP_ADMIN_EXPIRES &&
    timingSafeEqual(auth, `Bearer ${env.TEMP_ADMIN_SECRET}`) &&
    Date.now() < new Date(env.TEMP_ADMIN_EXPIRES).getTime()
  ) {
    return true;
  }
  return false;
}

async function clientHash(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "";
  const ua = request.headers.get("User-Agent") || "";
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + "|" + ua));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

// "YYYY-MM-DDTHH" — KST(UTC+9) 기준 시간대 버킷. 방문자가 현장(한국)에 있다고
// 가정하고 사람이 읽는 시간대 그래프가 되게 UTC 대신 KST로 자른다.
function kstHourBucket(date) {
  return new Date(date.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 13);
}

// 1학년 대상 배포 채널 코드(2026-11-11) — 목록 밖 값은 "other"로 저장해 임의
// 문자열이 DB에 쌓이지 않게 한다. docs/OPEN_ITEMS.md §11-1 참고.
const REF_ALLOW = new Set([
  "st1", "st2", "st3", "st4", "st5", "st6", "st7", "st8", "st9", "st10",
  "sh", "et", "in", "fd", "lt", "cc",
]);

function normalizeRef(raw) {
  if (!raw) return null;
  const v = raw.trim().toLowerCase().slice(0, 32);
  return REF_ALLOW.has(v) ? v : "other";
}

async function recordHeartbeat(env, request, ref) {
  const ch = await clientHash(request);
  const now = new Date();
  const jobs = [
    env.DB
      .prepare(
        `INSERT INTO active_sessions (client_hash, last_seen) VALUES (?1, ?2)
         ON CONFLICT(client_hash) DO UPDATE SET last_seen = excluded.last_seen`,
      )
      .bind(ch, now.toISOString())
      .run(),
    env.DB
      .prepare(
        `INSERT INTO visit_log (client_hash, hour_bucket) VALUES (?1, ?2)
         ON CONFLICT DO NOTHING`,
      )
      .bind(ch, kstHourBucket(now))
      .run(),
  ];
  if (ref) {
    jobs.push(
      env.DB
        .prepare(
          `INSERT INTO visit_source (client_hash, ref, first_seen) VALUES (?1, ?2, ?3)
           ON CONFLICT(client_hash) DO NOTHING`,
        )
        .bind(ch, ref, now.toISOString())
        .run(),
    );
  }
  await Promise.all(jobs);
}

// 폴링 주기(45초)의 2배 — 한 번 놓쳐도 "아직 접속 중"으로 침.
const ACTIVE_WINDOW_SEC = 90;

async function adminActiveUsers(request, env, cors) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const cutoff = new Date(Date.now() - ACTIVE_WINDOW_SEC * 1000).toISOString();
  const { results } = await env.DB
    .prepare(`SELECT COUNT(*) AS n FROM active_sessions WHERE last_seen > ?1`)
    .bind(cutoff)
    .all();
  return json({ count: results[0].n, window_seconds: ACTIVE_WINDOW_SEC }, 200, cors);
}

async function adminHourlyVisits(request, env, cors) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const { results } = await env.DB
    .prepare(`SELECT hour_bucket, COUNT(*) AS n FROM visit_log GROUP BY hour_bucket ORDER BY hour_bucket`)
    .all();
  return json({ hours: results || [] }, 200, cors);
}

async function adminVisitSources(request, env, cors) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const { results } = await env.DB
    .prepare(
      `SELECT s.ref,
              COUNT(*) AS visitors,
              SUM(CASE WHEN d.days > 1 THEN 1 ELSE 0 END) AS "returning"
       FROM visit_source s
       LEFT JOIN (
         SELECT client_hash, COUNT(DISTINCT substr(hour_bucket, 1, 10)) AS days
         FROM visit_log GROUP BY client_hash
       ) d ON d.client_hash = s.client_hash
       GROUP BY s.ref ORDER BY visitors DESC`,
    )
    .all();
  // 제보함에서 client_hash로 채널을 역추적하려면 집계 전 원본 매핑이 필요하다
  // (방문자는 적어서 통째로 내려도 괜찮음 — §11, 2026-11-12 제보 채널 분류).
  const { results: raw } = await env.DB.prepare(`SELECT client_hash, ref FROM visit_source`).all();
  return json({ sources: results || [], by_client: raw || [] }, 200, cors);
}

async function adminDeleteVisitSources(request, env, cors, ref) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  if (!ref) return json({ detail: "ref 쿼리 파라미터가 필요합니다." }, 400, cors);
  const { meta } = await env.DB.prepare(`DELETE FROM visit_source WHERE ref = ?1`).bind(ref).run();
  return json({ deleted: meta.changes || 0 }, 200, cors);
}

function rowToEvent(r) {
  return {
    id: r.id,
    environment: r.environment || "kaist",
    title: r.title,
    date_start: r.date_start,
    date_end: r.date_end,
    time_start: r.time_start,
    time_end: r.time_end,
    is_multiday: !!r.is_multiday,
    building_code: r.building_code,
    building_name: r.building_name,
    room: r.room,
    location_raw: r.location_raw,
    location_changed: !!r.location_changed,
    summary: r.summary,
    category: r.category || null, // 학술|강연|공연|행사|학과 설명회|공사/통제 | null(미분류) — LLM 분류, PATCH 전용(2026-10-25 6종 재설계)
    daily_recurring: !!r.daily_recurring, // true면 date_start~date_end 매일 time_start~time_end만(연속 아님) — 관리자 수동 지정
    lat: r.lat,
    lng: r.lng,
    geocode_source: r.geocode_source,
    source_url: r.source_url,
    image_url: r.image_url || null, // 포스터 이미지 — 공개 게시판 URL 직접 또는 R2 업로드 결과, /admin/ingest가 채움
    zone_id: r.zone_id || null, // 구간형 행사(공사·축제 구간 등) 묶음 키 — 같으면 프론트가 선으로 이어 그림(2026-10-17)
    zone_order: r.zone_order ?? null, // zone_id 안에서 선을 이을 순서
    event_group_id: r.event_group_id || null, // 마커 행 여러 개를 행사 1건으로 묶는 키(끊긴 구간, 순차 다중 장소 등) — 같으면 핀은 각자 찍히고 집계만 묶임(2026-10-30)
    food: r.food || null, // 간식 | 식사 | null(없음/미확인) — 분류와 별개인 "혜택" 플래그, PATCH 전용(2026-10-25)
    food_note: r.food_note || null,
    ended_reports: r.ended_reports || 0,
    result: r.result || null, // kaist | postech | null — admin에서만 설정(§경기 결과)
    ended: new Date(r.expires_at).getTime() <= Date.now(), // 끝난 행사(3일 회색 핀, B8)
  };
}

/* ---------- endpoints ---------- */

async function listMarkers(env, cors, q, environment) {
  // q 없는 전체 목록(/markers)은 끝난 행사도 3일(PURGE_GRACE_DAYS) 동안 회색 핀으로 보여준다(B8).
  // 검색(/markers/search)은 지금처럼 끝난 행사를 빼고 보여준다.
  const cutoff = q
    ? new Date().toISOString()
    : new Date(Date.now() - PURGE_GRACE_DAYS * 86400000).toISOString();
  let sql =
    `SELECT m.*, ` +
    `(SELECT COUNT(*) FROM marker_reports r WHERE r.marker_id = m.id AND r.kind = 'ended') AS ended_reports ` +
    `FROM markers m WHERE m.expires_at > ?1`;
  const binds = [cutoff];
  // environment 파라미터 없으면 지금처럼 전부 내려줌(하위 호환) — 여러 캠퍼스를
  // 동시에 운영하게 되면 프론트가 이 파라미터로 거르게 바뀔 것(docs/OPERATOR_ONBOARDING.md §2).
  if (environment) {
    sql += ` AND m.environment = ?${binds.length + 1}`;
    binds.push(environment);
  }
  if (q) {
    sql += ` AND (m.title LIKE ?${binds.length + 1} OR m.building_name LIKE ?${binds.length + 1} OR m.room LIKE ?${binds.length + 1} OR m.location_raw LIKE ?${binds.length + 1})`;
    binds.push(`%${q}%`);
  }
  sql += ` ORDER BY m.date_start, COALESCE(m.time_start, '99:99')`;
  const { results } = await env.DB.prepare(sql).bind(...binds).all();
  return json((results || []).map(rowToEvent), 200, cors);
}

async function postReport(request, env, cors, markerId) {
  const body = await request.json().catch(() => ({}));
  const kind = String(body.kind || "");
  if (!["ended", "moved", "wrong"].includes(kind)) {
    return json({ detail: "kind는 ended|moved|wrong 중 하나여야 합니다." }, 400, cors);
  }
  const marker = await env.DB.prepare(`SELECT id, expires_at FROM markers WHERE id = ?1`).bind(markerId).first();
  if (!marker) return json({ detail: `id=${markerId} 마커 없음` }, 404, cors);

  const now = new Date().toISOString();
  const ch = await clientHash(request);
  const note = body.note ? String(body.note).slice(0, 500) : null;

  await env.DB
    .prepare(`INSERT OR IGNORE INTO marker_reports (marker_id, kind, note, client_hash, created_at) VALUES (?1,?2,?3,?4,?5)`)
    .bind(markerId, kind, note, ch, now).run();

  if (kind === "moved") {
    await env.DB.prepare(`UPDATE markers SET location_changed = 1, updated_at = ?2 WHERE id = ?1`).bind(markerId, now).run();
  }
  const endedCount = (await env.DB
    .prepare(`SELECT COUNT(*) AS n FROM marker_reports WHERE marker_id = ?1 AND kind = 'ended'`)
    .bind(markerId).first()).n;
  // 종료 제보로 마커를 지도에서 없애지 않는다 — 프론트가 ended_reports 카운트로
  // 회색("종료됨") 처리하고, 마커는 실제 TTL(행사 종료 시각)까지 유지한다
  // (FRONTEND_POKA.md §5). expired 는 하위 호환용으로 항상 false.
  return json({ ok: true, ended_reports: endedCount, expired: false }, 200, cors);
}

// 사용자 제출 큐(POST /analyze 복구, docs/IMPLEMENTATION.md §4-10) — 즉시
// 추출하지 않고 D1에 pending으로 쌓아두면 로컬 watcher 또는 GitHub Actions가
// Worker lease를 점유해 처리한다. 공개 엔드포인트라 입력 자체는
// 아주 느슨하게만 검증(최종 품질은 추출기가 실패/성공으로 걸러줌).
// "YYYY-MM-DD" — KST 기준 오늘 날짜. 관리자가 축제 시작/종료일을 KST 달력
// 기준으로 입력할 거라, kstHourBucket과 같은 +9시간 트릭으로 맞춘다.
function kstToday() {
  return kstHourBucket(new Date()).slice(0, 10);
}

async function getSpecialPeriod(request, env, cors) {
  const row = await env.DB.prepare(`SELECT * FROM special_period WHERE id = 1`).first();
  const today = kstToday();
  if (!row || !row.start_date || !row.end_date || today < row.start_date || today > row.end_date) {
    return json({ active: false }, 200, cors);
  }
  return json(
    { active: true, name: row.name, start_date: row.start_date, end_date: row.end_date, marker_color: row.marker_color },
    200,
    cors,
  );
}

async function adminGetSpecialPeriod(request, env, cors) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const row = await env.DB.prepare(`SELECT * FROM special_period WHERE id = 1`).first();
  return json(row || {}, 200, cors);
}

async function adminSetSpecialPeriod(request, env, cors) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const body = await request.json().catch(() => ({}));
  const name = String(body.name || "").trim().slice(0, 100);
  const startDate = String(body.start_date || "").trim();
  const endDate = String(body.end_date || "").trim();
  const markerColor = body.marker_color ? String(body.marker_color).trim().slice(0, 20) : null;
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  if (!name || !dateRe.test(startDate) || !dateRe.test(endDate)) {
    return json({ detail: "name, start_date, end_date(YYYY-MM-DD)는 필수입니다." }, 400, cors);
  }
  await env.DB
    .prepare(
      `INSERT INTO special_period (id, name, start_date, end_date, marker_color, updated_at)
       VALUES (1, ?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name, start_date = excluded.start_date,
         end_date = excluded.end_date, marker_color = excluded.marker_color,
         updated_at = excluded.updated_at`,
    )
    .bind(name, startDate, endDate, markerColor, new Date().toISOString())
    .run();
  return json({ ok: true }, 200, cors);
}

async function adminClearSpecialPeriod(request, env, cors) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  await env.DB.prepare(`DELETE FROM special_period WHERE id = 1`).run();
  return json({ ok: true }, 200, cors);
}

async function postSubmission(request, env, cors) {
  const body = await request.json().catch(() => ({}));
  const text = body.text ? String(body.text).trim().slice(0, 5000) : null;
  const url = body.url ? String(body.url).trim().slice(0, 2000) : null;
  const email = body.email ? String(body.email).trim().slice(0, 200) : null;
  if (!text && !url) {
    return json({ detail: "text 또는 url 중 하나는 반드시 있어야 합니다." }, 400, cors);
  }
  // 엄밀한 RFC 5322 검증은 과함 — 오타 걸러내는 수준으로만(실제 발송 성공
  // 여부는 process_submissions.py의 SMTP 단계에서 실패해도 전체를 안 죽임).
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ detail: "email 형식이 올바르지 않습니다." }, 400, cors);
  }
  const token = crypto.randomUUID();
  const ch = await clientHash(request);
  await env.DB
    .prepare(
      `INSERT INTO submissions (token, text, url, email, client_hash, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)`,
    )
    .bind(token, text, url, email, ch, new Date().toISOString())
    .run();
  return json({ token }, 200, cors);
}

async function getSubmission(request, env, cors, token) {
  const row = await env.DB
    .prepare(`SELECT status, result, created_at FROM submissions WHERE token = ?1`)
    .bind(token)
    .first();
  if (!row) return json({ detail: "존재하지 않는 제출입니다." }, 404, cors);
  return json(row, 200, cors);
}

async function adminSubmissionsPending(request, env, cors) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const now = new Date().toISOString();
  const { results } = await env.DB
    .prepare(
      `SELECT id, text, url, email, created_at FROM submissions
       WHERE status = 'pending' AND (claim_until IS NULL OR claim_until <= ?1)
       ORDER BY created_at ASC LIMIT 50`,
    )
    .bind(now)
    .all();
  return json(results || [], 200, cors);
}

async function adminClaimSubmissions(request, env, cors) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);

  const limitParam = new URL(request.url).searchParams.get("limit");
  const limit = limitParam === null ? 50 : Number(limitParam);
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    return json({ detail: "limit은 1부터 50 사이의 정수여야 합니다." }, 400, cors);
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const claimUntil = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
  const claimToken = crypto.randomUUID();
  const { results } = await env.DB.prepare(
    `UPDATE submissions
     SET claim_token = ?1, claim_until = ?2
     WHERE id IN (
       SELECT id FROM submissions
       WHERE status = 'pending' AND (claim_until IS NULL OR claim_until <= ?3)
       ORDER BY created_at ASC LIMIT ?4
     )
     RETURNING id, text, url, email, created_at`,
  ).bind(claimToken, claimUntil, nowIso, limit).all();

  return json({ claim_token: claimToken, submissions: results || [] }, 200, cors);
}

async function adminSubmissionsAll(request, env, cors) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const { results } = await env.DB
    .prepare(`SELECT * FROM submissions ORDER BY created_at DESC LIMIT 200`)
    .all();
  return json(results || [], 200, cors);
}

async function adminSubmissionResult(request, env, cors, id) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const body = await request.json().catch(() => ({}));
  const status = body.status === "done" || body.status === "failed" ? body.status : null;
  if (!status) return json({ detail: "status는 done 또는 failed여야 합니다." }, 400, cors);
  const claimToken = typeof body.claim_token === "string" ? body.claim_token : null;
  const result = body.result ? String(body.result).trim().slice(0, 500) : null;
  const now = new Date().toISOString();
  const query = claimToken
    ? env.DB.prepare(
      `UPDATE submissions
       SET status = ?2, result = ?3, processed_at = ?4, claim_token = NULL, claim_until = NULL
       WHERE id = ?1 AND status = 'pending' AND claim_token = ?5`,
    ).bind(id, status, result, now, claimToken)
    : env.DB.prepare(
      `UPDATE submissions
       SET status = ?2, result = ?3, processed_at = ?4, claim_token = NULL, claim_until = NULL
       WHERE id = ?1 AND status = 'pending' AND (claim_token IS NULL OR claim_until <= ?5)`,
    ).bind(id, status, result, now, now);
  const { meta } = await query.run();
  if (!meta.changes) return json({ detail: "제출 점유가 만료됐거나 이미 처리됐습니다." }, 409, cors);
  return json({ ok: true }, 200, cors);
}

async function postFeedback(request, env, cors) {
  const body = await request.json().catch(() => ({}));
  const message = String(body.message || "").trim().slice(0, 2000);
  if (!message) return json({ detail: "message가 비어 있습니다." }, 400, cors);
  const ch = await clientHash(request);
  await env.DB
    .prepare(`INSERT INTO feedback (message, client_hash, created_at) VALUES (?1, ?2, ?3)`)
    .bind(message, ch, new Date().toISOString()).run();
  return json({ ok: true }, 200, cors);
}

// v6: SUS 10문항 + 소속(세그멘테이션) + Raw NASA-TLX 6문항 + 코멘트, 단일
// 제출. 인증 불필요, 누구나(카포전 현장 방문자 전원) 제출 가능. 근거는
// docs/SURVEY_INSTRUMENT.md, 운영 스펙은 docs/FIELD_SURVEY.md v6 §2. 원점수만
// 저장하고, 점수 계산은 조회 시점(adminReadSus)에 한다 — 계산식이 나중에
// 바뀌어도 원본 응답은 그대로 보존.
const AFFILIATIONS = [
  "kaist_undergrad",
  "kaist_grad",
  "postech_undergrad",
  "postech_grad",
  "staff",
  "visitor",
];
const TLX_FIELDS = [
  "tlx_mental",
  "tlx_physical",
  "tlx_temporal",
  "tlx_performance",
  "tlx_effort",
  "tlx_frustration",
];

async function postSusSurvey(request, env, cors) {
  const body = await request.json().catch(() => ({}));

  const answers = [];
  for (let i = 1; i <= 10; i++) {
    const v = Number(body[`q${i}`]);
    if (!Number.isInteger(v) || v < 1 || v > 5) {
      return json({ detail: `q${i}는 1~5 사이의 정수여야 합니다.` }, 400, cors);
    }
    answers.push(v);
  }

  const affiliation = String(body.affiliation || "");
  if (!AFFILIATIONS.includes(affiliation)) {
    return json({ detail: `affiliation은 ${AFFILIATIONS.join(", ")} 중 하나여야 합니다.` }, 400, cors);
  }

  const tlxValues = [];
  for (const field of TLX_FIELDS) {
    const v = Number(body[field]);
    if (!Number.isInteger(v) || v < 0 || v > 100) {
      return json({ detail: `${field}는 0~100 사이의 정수여야 합니다.` }, 400, cors);
    }
    tlxValues.push(v);
  }

  const comment = body.comment ? String(body.comment).trim().slice(0, 1000) : null;
  const ch = await clientHash(request);
  await env.DB
    .prepare(
      `INSERT INTO sus_responses
         (q1,q2,q3,q4,q5,q6,q7,q8,q9,q10,affiliation,
          tlx_mental,tlx_physical,tlx_temporal,tlx_performance,tlx_effort,tlx_frustration,
          comment,client_hash,created_at)
       VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20)`,
    )
    .bind(...answers, affiliation, ...tlxValues, comment, ch, new Date().toISOString())
    .run();
  return json({ ok: true }, 200, cors);
}

// SUS 점수 계산: 홀수 문항(긍정형)은 (답-1), 짝수 문항(부정형)은 (5-답)을 더해서
// 0~40 → ×2.5로 0~100 스케일. Brooke(1996) 원 채점법 그대로.
function susScore(r) {
  const odd = [r.q1, r.q3, r.q5, r.q7, r.q9].reduce((s, v) => s + (v - 1), 0);
  const even = [r.q2, r.q4, r.q6, r.q8, r.q10].reduce((s, v) => s + (5 - v), 0);
  return (odd + even) * 2.5;
}

// Raw TLX 점수 계산: 6개 하위척도 단순 평균. Performance만 방향이 반대라서
// (100-응답값)으로 뒤집은 뒤 나머지 5개와 함께 평균 — docs/SURVEY_INSTRUMENT.md §3.
// 과거 SUS-only 응답(v6 이전, TLX 필드 null)은 null 반환.
function tlxScore(r) {
  if (TLX_FIELDS.some((f) => r[f] === null || r[f] === undefined)) return null;
  const sum =
    r.tlx_mental + r.tlx_physical + r.tlx_temporal +
    (100 - r.tlx_performance) + r.tlx_effort + r.tlx_frustration;
  return Math.round((sum / 6) * 10) / 10;
}

async function adminReadSus(request, env, cors) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const { results } = await env.DB
    .prepare(`SELECT * FROM sus_responses ORDER BY created_at DESC LIMIT 500`)
    .all();
  const rows = (results || []).map((r) => ({ ...r, sus_score: susScore(r), tlx_score: tlxScore(r) }));
  const average = rows.length
    ? Math.round((rows.reduce((s, r) => s + r.sus_score, 0) / rows.length) * 10) / 10
    : null;
  const tlxRows = rows.filter((r) => r.tlx_score !== null);
  const averageTlx = tlxRows.length
    ? Math.round((tlxRows.reduce((s, r) => s + r.tlx_score, 0) / tlxRows.length) * 10) / 10
    : null;
  return json(
    { count: rows.length, average_sus_score: average, average_tlx_score: averageTlx, responses: rows },
    200,
    cors,
  );
}

async function adminIngest(request, env, cors) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const body = await request.json().catch(() => ({}));
  const markers = Array.isArray(body.markers) ? body.markers : [];
  if (!markers.length) return json({ detail: "markers 배열이 비어 있습니다." }, 400, cors);

  const { results: tombRows } = await env.DB.prepare(`SELECT natural_key FROM marker_tombstones`).all();
  const tombstoned = new Set((tombRows || []).map((r) => r.natural_key));
  const accepted = markers.filter((m) => !tombstoned.has(m.natural_key));

  const { results: handRows } = await env.DB
    .prepare(`SELECT natural_key, hand_edited_fields FROM markers WHERE hand_edited_fields IS NOT NULL`)
    .all();
  const handEdited = new Map(
    (handRows || []).map((r) => [r.natural_key, new Set(JSON.parse(r.hand_edited_fields))]),
  );

  const placeholders = MARKER_COLS.map((_, i) => `?${i + 1}`).join(", ");
  const sqlByProtected = new Map();
  const sqlFor = (protectedFields) => {
    const key = [...protectedFields].sort().join(",");
    if (!sqlByProtected.has(key)) {
      const updates = MARKER_COLS
        .filter((c) => c !== "natural_key" && !protectedFields.has(c))
        .map((c) => `${c} = excluded.${c}`).join(", ");
      sqlByProtected.set(
        key,
        `INSERT INTO markers (${MARKER_COLS.join(", ")}) VALUES (${placeholders}) ` +
          `ON CONFLICT(natural_key) DO UPDATE SET ${updates}`,
      );
    }
    return sqlByProtected.get(key);
  };

  const now = new Date().toISOString();
  const stmts = accepted.map((m) => {
    const vals = MARKER_COLS.map((c) => {
      if (c === "created_at" || c === "updated_at") return m[c] || now;
      if (c === "environment") return m[c] || "kaist"; // 안 보내는 기존 스크립트 호환(push_kapo_venues.py 등)
      if (c === "is_multiday" || c === "location_changed") return m[c] ? 1 : 0;
      return m[c] ?? null;
    });
    const protectedFields = handEdited.get(m.natural_key) || new Set();
    return env.DB.prepare(sqlFor(protectedFields)).bind(...vals);
  });
  if (stmts.length) await env.DB.batch(stmts);
  return json({ upserted: accepted.length, skipped: markers.length - accepted.length }, 200, cors);
}

async function adminRead(request, env, cors, what) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const sql = what === "reports"
    ? `SELECT r.*, m.title FROM marker_reports r LEFT JOIN markers m ON m.id = r.marker_id ORDER BY r.created_at DESC LIMIT 500`
    : `SELECT * FROM feedback ORDER BY created_at DESC LIMIT 500`;
  const { results } = await env.DB.prepare(sql).all();
  return json(results || [], 200, cors);
}

// 결과 입력용 — 만료된 마커도 봐야 한다(경기가 끝나야 결과를 입력하니, 종료
// 시각 직후엔 공개 GET /markers에서 이미 빠졌을 수 있음). rowToEvent 그대로 재사용.
async function adminListMarkers(request, env, cors) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const { results } = await env.DB
    .prepare(`SELECT * FROM markers ORDER BY date_start, COALESCE(time_start, '99:99')`)
    .all();
  return json((results || []).map(toAdminRow), 200, cors);
}

function toAdminRow(r) {
  return {
    ...rowToEvent(r),
    hand_edited_fields: r.hand_edited_fields ? JSON.parse(r.hand_edited_fields) : [],
    raw_text: r.raw_text || null, // LLM 분류 입력용 원문 — 관리자 응답에만, 공개 GET /markers엔 안 나감(rowToEvent에 없음)
    created_at: r.created_at, // verify_event_datetime.py가 "최근 N시간" 필터링에 씀 — rowToEvent에 없어서 2026-10-25~10-31 내내 undefined였음(2026-11-01 수정)
    expires_at: r.expires_at,
  };
}

// 관리자 조기 종료 처리(B8). expires_at을 지금으로 당기고 hand_edited_fields에 넣어서,
// 자동 수집이 종료 시각을 원래대로 되돌려 행사를 되살리지 않게 한다(B2의 보호를 그대로 씀).
async function adminEndMarker(request, env, cors, id) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const row = await env.DB.prepare(`SELECT * FROM markers WHERE id = ?1`).bind(id).first();
  if (!row) return json({ detail: `id=${id} 마커 없음` }, 404, cors);

  const now = new Date().toISOString();
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    return json(toAdminRow(row), 200, cors); // 이미 끝남 — 아무것도 안 바꿈
  }
  const handEdited = [...new Set([
    ...(row.hand_edited_fields ? JSON.parse(row.hand_edited_fields) : []),
    "expires_at",
  ])];
  await env.DB
    .prepare(`UPDATE markers SET expires_at = ?1, hand_edited_fields = ?2, updated_at = ?3 WHERE id = ?4`)
    .bind(now, JSON.stringify(handEdited), now, id)
    .run();

  const updated = await env.DB.prepare(`SELECT * FROM markers WHERE id = ?1`).bind(id).first();
  return json(toAdminRow(updated), 200, cors);
}

// 손댄 칸 하나를 자동 수집 쪽으로 되돌린다. 다음 수집 때 자동 값이 돌아옴(즉시 아님).
async function adminResetField(request, env, cors, id) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const body = await request.json().catch(() => ({}));
  const row = await env.DB.prepare(`SELECT * FROM markers WHERE id = ?1`).bind(id).first();
  if (!row) return json({ detail: `id=${id} 마커 없음` }, 404, cors);

  const handEdited = row.hand_edited_fields ? JSON.parse(row.hand_edited_fields) : [];
  if (typeof body.field !== "string" || !handEdited.includes(body.field)) {
    return json({ detail: "손으로 고친 칸이 아닙니다." }, 400, cors);
  }
  const remaining = handEdited.filter((f) => f !== body.field);
  await env.DB
    .prepare(`UPDATE markers SET hand_edited_fields = ?1, updated_at = ?2 WHERE id = ?3`)
    .bind(remaining.length ? JSON.stringify(remaining) : null, new Date().toISOString(), id)
    .run();

  const updated = await env.DB.prepare(`SELECT * FROM markers WHERE id = ?1`).bind(id).first();
  return json(toAdminRow(updated), 200, cors);
}

// 제목·내용만 고친다(4-2절). 고친 칸은 hand_edited_fields에 쌓여서 다음 수집이 덮어쓰지 않는다(B2).
// LLM이 분류하는 종류 — 2026-10-25 6종으로 재설계(세미나/강연·행사/공연·동아리 행사 3종을
// 학술/강연/행사로 다시 나눔, 동아리 행사는 행사로 흡수). 학술/강연은 발표자 신분이 아니라
// 내용 기준(연구·학술 담론이면 학술, 교육·커리어·대담 등 비학술이면 강연). 학과 설명회는
// 11월 전공 배정 시즌 대응 신설. "비행사"는 여기 안 넣음 — 그건 마커를 남겨두는 값이 아니라
// DELETE 대상이라, PATCH로 붙이면 안 됨(enrich 스크립트는 is_event:false면 DELETE 호출,
// true면 이 여섯 중 하나로 PATCH).
const MARKER_CATEGORIES = ["학술", "강연", "공연", "행사", "학과 설명회", "공사/통제"];
// 분류(category)와 별개인 "혜택" 플래그(2026-10-25) — null은 없음/미확인.
const FOOD_VALUES = ["간식", "식사"];

async function adminPatchMarker(request, env, cors, id) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const body = await request.json().catch(() => ({}));
  const changes = {};
  if (body.title !== undefined) {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title || title.length > 120) return json({ detail: "제목은 앞뒤 공백을 뺀 1~120자여야 합니다." }, 400, cors);
    changes.title = title;
  }
  if (body.summary !== undefined) {
    if (body.summary !== null && (typeof body.summary !== "string" || body.summary.length > 2000)) {
      return json({ detail: "내용은 2000자 이하 문자열이거나 null이어야 합니다." }, 400, cors);
    }
    changes.summary = body.summary === null ? null : body.summary.trim() || null;
  }
  if (body.category !== undefined) {
    if (body.category !== null && !MARKER_CATEGORIES.includes(body.category)) {
      return json({ detail: `category는 ${MARKER_CATEGORIES.join(", ")} 중 하나이거나 null이어야 합니다("비행사"는 DELETE 대상).` }, 400, cors);
    }
    changes.category = body.category;
  }
  if (body.daily_recurring !== undefined) {
    if (typeof body.daily_recurring !== "boolean") {
      return json({ detail: "daily_recurring은 true/false여야 합니다." }, 400, cors);
    }
    changes.daily_recurring = body.daily_recurring ? 1 : 0;
  }
  if (body.zone_id !== undefined) {
    if (body.zone_id !== null && typeof body.zone_id !== "string") {
      return json({ detail: "zone_id는 문자열이거나 null이어야 합니다." }, 400, cors);
    }
    changes.zone_id = body.zone_id;
  }
  if (body.zone_order !== undefined) {
    if (body.zone_order !== null && !Number.isInteger(body.zone_order)) {
      return json({ detail: "zone_order는 정수이거나 null이어야 합니다." }, 400, cors);
    }
    changes.zone_order = body.zone_order;
  }
  if (body.food !== undefined) {
    if (body.food !== null && !FOOD_VALUES.includes(body.food)) {
      return json({ detail: `food는 ${FOOD_VALUES.join(", ")} 중 하나이거나 null(없음)이어야 합니다.` }, 400, cors);
    }
    changes.food = body.food;
  }
  if (body.food_note !== undefined) {
    if (body.food_note !== null && (typeof body.food_note !== "string" || body.food_note.length > 80)) {
      return json({ detail: "food_note는 80자 이하 문자열이거나 null이어야 합니다." }, 400, cors);
    }
    changes.food_note = body.food_note === null ? null : body.food_note.trim() || null;
  }
  if (body.room !== undefined) {
    const room = typeof body.room === "string" ? body.room.trim() : "";
    if (!room || room.length > 120) return json({ detail: "room은 앞뒤 공백을 뺀 1~120자여야 합니다." }, 400, cors);
    changes.room = room;
  }
  if (body.event_group_id !== undefined) {
    if (body.event_group_id !== null && typeof body.event_group_id !== "string") {
      return json({ detail: "event_group_id는 문자열이거나 null이어야 합니다." }, 400, cors);
    }
    changes.event_group_id = body.event_group_id;
  }
  if (body.location_raw !== undefined) {
    if (body.location_raw !== null && (typeof body.location_raw !== "string" || body.location_raw.length > 80)) {
      return json({ detail: "location_raw는 80자 이하 문자열이거나 null이어야 합니다." }, 400, cors);
    }
    changes.location_raw = body.location_raw === null ? null : body.location_raw.trim() || null;
  }
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const TIME_RE = /^\d{2}:\d{2}$/;
  if (body.date_start !== undefined) {
    if (typeof body.date_start !== "string" || !DATE_RE.test(body.date_start)) {
      return json({ detail: "date_start는 YYYY-MM-DD 형식이어야 합니다." }, 400, cors);
    }
    changes.date_start = body.date_start;
  }
  if (body.date_end !== undefined) {
    if (body.date_end !== null && !DATE_RE.test(body.date_end)) {
      return json({ detail: "date_end는 YYYY-MM-DD 형식이거나 null이어야 합니다." }, 400, cors);
    }
    changes.date_end = body.date_end;
  }
  if (body.time_start !== undefined) {
    if (body.time_start !== null && !TIME_RE.test(body.time_start)) {
      return json({ detail: "time_start는 HH:MM 형식이거나 null이어야 합니다." }, 400, cors);
    }
    changes.time_start = body.time_start;
  }
  if (body.time_end !== undefined) {
    if (body.time_end !== null && !TIME_RE.test(body.time_end)) {
      return json({ detail: "time_end는 HH:MM 형식이거나 null이어야 합니다." }, 400, cors);
    }
    changes.time_end = body.time_end;
  }
  const cols = Object.keys(changes);
  if (!cols.length) {
    return json({ detail: "title·summary·category·daily_recurring·zone_id·zone_order·food·food_note·room·location_raw·event_group_id·date_start·date_end·time_start·time_end 중 하나 이상이 필요합니다." }, 400, cors);
  }

  const row = await env.DB.prepare(`SELECT * FROM markers WHERE id = ?1`).bind(id).first();
  if (!row) return json({ detail: `id=${id} 마커 없음` }, 404, cors);

  // 날짜/시간을 손으로 고치면 is_multiday·expires_at도 그 값 기준으로 다시 계산한다
  // (안 하면 옛 date_end 기준 expires_at이 그대로 남아 마커가 너무 일찍/늦게 사라짐).
  if ("date_start" in changes || "date_end" in changes || "time_end" in changes) {
    const dateStart = changes.date_start ?? row.date_start;
    const dateEnd = "date_end" in changes ? changes.date_end : row.date_end;
    const timeEnd = "time_end" in changes ? changes.time_end : row.time_end;
    changes.is_multiday = dateEnd && dateEnd !== dateStart ? 1 : 0;
    changes.expires_at = expiresAtFromKst(dateEnd || dateStart, timeEnd || "23:59");
  }
  const colsFinal = Object.keys(changes);

  const handEdited = [...new Set([
    ...(row.hand_edited_fields ? JSON.parse(row.hand_edited_fields) : []),
    ...colsFinal,
  ])];
  const setSql = colsFinal.map((c, i) => `${c} = ?${i + 1}`).join(", ");
  const n = colsFinal.length;
  await env.DB
    .prepare(`UPDATE markers SET ${setSql}, hand_edited_fields = ?${n + 1}, updated_at = ?${n + 2} WHERE id = ?${n + 3}`)
    .bind(...colsFinal.map((c) => changes[c]), JSON.stringify(handEdited), new Date().toISOString(), id)
    .run();

  const updated = await env.DB.prepare(`SELECT * FROM markers WHERE id = ?1`).bind(id).first();
  return json(toAdminRow(updated), 200, cors);
}

// 경기 결과(카포전 깃발) 설정 — admin 페이지 "경기 결과" 섹션 전용.
async function adminSetResult(request, env, cors, markerId) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const body = await request.json().catch(() => ({}));
  const result = body.result === "kaist" || body.result === "postech" ? body.result : null;
  const marker = await env.DB.prepare(`SELECT id FROM markers WHERE id = ?1`).bind(markerId).first();
  if (!marker) return json({ detail: `id=${markerId} 마커 없음` }, 404, cors);

  await env.DB
    .prepare(`UPDATE markers SET result = ?2, updated_at = ?3 WHERE id = ?1`)
    .bind(markerId, result, new Date().toISOString()).run();
  return json({ ok: true, result }, 200, cors);
}

// 마커 하나에 쌓인 제보를 전부 정리 — 관리 페이지 "초기화" 버튼(§ 관리 도구).
// 잘못 누른 테스트 제보, 처리 끝난 실제 제보를 지울 때 사용. marker_reports 삭제 +
// location_changed 해제까지 한 번에 — ended_reports/⚠장소변경 배지가 다시 깨끗해진다.
async function adminResolveMarker(request, env, cors, markerId) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const marker = await env.DB.prepare(`SELECT id FROM markers WHERE id = ?1`).bind(markerId).first();
  if (!marker) return json({ detail: `id=${markerId} 마커 없음` }, 404, cors);

  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`UPDATE markers SET location_changed = 0, updated_at = ?2 WHERE id = ?1`).bind(markerId, now),
    env.DB.prepare(`DELETE FROM marker_reports WHERE marker_id = ?1`).bind(markerId),
  ]);
  return json({ ok: true }, 200, cors);
}

// 제보 1건만 취소(예: ended는 남기고 moved만 취소, 여러 ended 중 하나만).
// moved 제보를 지워서 그 마커에 남은 moved 제보가 0건이 되면 location_changed도
// 같이 해제한다 — 안 그러면 ⚠장소변경 배지가 원인(제보) 없이 계속 남는다.
async function adminDeleteReport(request, env, cors, id) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const report = await env.DB.prepare(`SELECT marker_id, kind FROM marker_reports WHERE id = ?1`).bind(id).first();
  if (!report) return json({ ok: true }, 200, cors); // 이미 없음 — 멱등하게 처리

  await env.DB.prepare(`DELETE FROM marker_reports WHERE id = ?1`).bind(id).run();

  if (report.kind === "moved") {
    const remaining = (await env.DB
      .prepare(`SELECT COUNT(*) AS n FROM marker_reports WHERE marker_id = ?1 AND kind = 'moved'`)
      .bind(report.marker_id).first()).n;
    if (remaining === 0) {
      await env.DB
        .prepare(`UPDATE markers SET location_changed = 0, updated_at = ?2 WHERE id = ?1`)
        .bind(report.marker_id, new Date().toISOString()).run();
    }
  }
  return json({ ok: true }, 200, cors);
}

// 의견 1건 삭제(처리완료).
async function adminDeleteRow(request, env, cors, table, id) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  await env.DB.prepare(`DELETE FROM ${table} WHERE id = ?1`).bind(id).run();
  return json({ ok: true }, 200, cors);
}

// 마커 자체를 완전히 지운다(제보 흔적까지) — natural_key 자체가 스케줄에서
// 사라진 옛 마커 정리용. push_kapo_venues.py 재실행은 upsert만 하지 삭제는
// 안 하므로, 구조가 바뀌어 통짜 마커를 세분화한 경우처럼 이 방법으로 치워야 한다.
async function adminDeleteMarker(request, env, cors, id) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const marker = await env.DB.prepare(`SELECT id, natural_key FROM markers WHERE id = ?1`).bind(id).first();
  if (marker) {
    await env.DB.batch([
      ...tombstoneStatements(env, [marker], "admin"),
      env.DB.prepare(`DELETE FROM marker_reports WHERE marker_id = ?1`).bind(id),
      env.DB.prepare(`DELETE FROM markers WHERE id = ?1`).bind(id),
    ]);
  }
  return json({ ok: true }, 200, cors);
}

/* ---------- 직접 등록 + 구간형 행사 (B12, 2026-10-18, docs/ADMIN_REDESIGN.md §4-3·4-6) ---------- */

// 건물 코드→좌표. 자동 수집(core/geocoder.py)과 같은 규칙: 첫 입구, 없으면 중심.
function buildingCoord(entry) {
  const p = (entry.entrances && entry.entrances[0]) || entry.centroid;
  return p ? { lat: p.lat, lng: p.lon } : null;
}

// "YYYY-MM-DD" + "HH:MM"(KST, UTC+9)을 UTC ISO로. 직접 등록 화면이 날짜·시간만
// 주고 expires_at은 서버가 계산한다(자동 수집은 Python core/ttl_manager가 이미 계산해서 줌).
function expiresAtFromKst(dateStr, timeStr) {
  return new Date(`${dateStr}T${timeStr}:00+09:00`).toISOString();
}

async function adminListBuildings(request, env, cors) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const rows = Object.entries(KAIST_BUILDINGS)
    .map(([code, entry]) => {
      const coord = buildingCoord(entry);
      return coord ? { code, name: entry.name, lat: coord.lat, lng: coord.lng } : null;
    })
    .filter(Boolean);
  return json(rows, 200, cors);
}

async function adminCreateMarker(request, env, cors) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const body = await request.json().catch(() => ({}));
  const m = body.marker || {};

  const title = typeof m.title === "string" ? m.title.trim() : "";
  if (!title || title.length > 120) return json({ detail: "제목은 앞뒤 공백을 뺀 1~120자여야 합니다." }, 400, cors);
  if (typeof m.date_start !== "string" || !m.date_start) return json({ detail: "date_start가 필요합니다." }, 400, cors);
  if (typeof m.lat !== "number" || typeof m.lng !== "number") return json({ detail: "lat·lng이 필요합니다." }, 400, cors);
  if (m.geocode_source !== "manual_snap" && m.geocode_source !== "manual_click") {
    return json({ detail: "geocode_source는 manual_snap 또는 manual_click이어야 합니다." }, 400, cors);
  }
  if (m.category !== undefined && m.category !== null && !MARKER_CATEGORIES.includes(m.category)) {
    return json({ detail: `category는 ${MARKER_CATEGORIES.join(", ")} 중 하나이거나 null이어야 합니다.` }, 400, cors);
  }
  if (m.food !== undefined && m.food !== null && !FOOD_VALUES.includes(m.food)) {
    return json({ detail: `food는 ${FOOD_VALUES.join(", ")} 중 하나이거나 null이어야 합니다.` }, 400, cors);
  }
  if (m.food_note !== undefined && m.food_note !== null && (typeof m.food_note !== "string" || m.food_note.length > 80)) {
    return json({ detail: "food_note는 80자 이하 문자열이거나 null이어야 합니다." }, 400, cors);
  }

  const dateEnd = m.date_end || null;
  const isMultiday = dateEnd && dateEnd !== m.date_start ? 1 : 0;
  const locationRaw = m.building_name ? (m.room ? `${m.building_name} ${m.room}` : m.building_name) : null;
  const expiresAt = expiresAtFromKst(dateEnd || m.date_start, m.time_end || "23:59");
  const now = new Date().toISOString();
  const naturalKey = `manual-${crypto.randomUUID()}`;

  await env.DB.prepare(
    `INSERT INTO markers (
       natural_key, environment, title, date_start, date_end, time_start, time_end, is_multiday,
       building_code, building_name, room, location_raw, location_changed, summary, category,
       lat, lng, geocode_source, expires_at, created_at, updated_at, food, food_note
     ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23)`,
  ).bind(
    naturalKey, "kaist", title, m.date_start, dateEnd, m.time_start || null, m.time_end || null, isMultiday,
    m.building_code || null, m.building_name || null, m.room || null, locationRaw, 0, m.summary || null,
    m.category || null, m.lat, m.lng, m.geocode_source, expiresAt, now, now,
    m.food || null, m.food_note || null,
  ).run();

  const row = await env.DB.prepare(`SELECT * FROM markers WHERE natural_key = ?1`).bind(naturalKey).first();

  if (body.submission_id) {
    await env.DB.prepare(
      `UPDATE submissions
       SET status = ?2, result = ?3, processed_at = ?4, claim_token = NULL, claim_until = NULL
       WHERE id = ?1`,
    )
      .bind(body.submission_id, "done", title.slice(0, 500), now).run();
  }

  return json(toAdminRow(row), 201, cors);
}

async function adminPutZone(request, env, cors, zoneId) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const body = await request.json().catch(() => ({}));

  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title || title.length > 120) return json({ detail: "제목은 앞뒤 공백을 뺀 1~120자여야 합니다." }, 400, cors);
  if (typeof body.date_start !== "string" || !body.date_start) return json({ detail: "date_start가 필요합니다." }, 400, cors);
  const points = Array.isArray(body.points) ? body.points : [];
  if (points.length < 2) return json({ detail: "points는 2개 이상이어야 합니다." }, 400, cors);
  for (const p of points) {
    if (typeof p.lat !== "number" || typeof p.lng !== "number" || typeof p.label !== "string") {
      return json({ detail: "points의 각 점은 lat·lng·label이 필요합니다." }, 400, cors);
    }
  }
  if (body.category !== undefined && body.category !== null && !MARKER_CATEGORIES.includes(body.category)) {
    return json({ detail: `category는 ${MARKER_CATEGORIES.join(", ")} 중 하나이거나 null이어야 합니다.` }, 400, cors);
  }
  if (body.food !== undefined && body.food !== null && !FOOD_VALUES.includes(body.food)) {
    return json({ detail: `food는 ${FOOD_VALUES.join(", ")} 중 하나이거나 null이어야 합니다.` }, 400, cors);
  }
  if (body.food_note !== undefined && body.food_note !== null && (typeof body.food_note !== "string" || body.food_note.length > 80)) {
    return json({ detail: "food_note는 80자 이하 문자열이거나 null이어야 합니다." }, 400, cors);
  }

  const dateEnd = body.date_end || null;
  const isMultiday = dateEnd && dateEnd !== body.date_start ? 1 : 0;
  const expiresAt = expiresAtFromKst(dateEnd || body.date_start, body.time_end || "23:59");
  const now = new Date().toISOString();

  const { results: existing } = await env.DB.prepare(`SELECT id, natural_key FROM markers WHERE zone_id = ?1`).bind(zoneId).all();

  await env.DB.batch([
    ...tombstoneStatements(env, existing || [], "zone_replace"),
    env.DB.prepare(`DELETE FROM marker_reports WHERE marker_id IN (SELECT id FROM markers WHERE zone_id = ?1)`).bind(zoneId),
    env.DB.prepare(`DELETE FROM markers WHERE zone_id = ?1`).bind(zoneId),
    ...points.map((p, i) => env.DB.prepare(
      `INSERT INTO markers (
         natural_key, environment, title, date_start, date_end, time_start, time_end, is_multiday,
         building_code, building_name, room, location_raw, location_changed, summary, category,
         lat, lng, geocode_source, zone_id, zone_order, expires_at, created_at, updated_at, food, food_note
       ) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22,?23,?24,?25)`,
    ).bind(
      `manual-${zoneId}-${i + 1}`, "kaist", title, body.date_start, dateEnd, body.time_start || null, body.time_end || null,
      isMultiday, p.building_code || null, p.building_name || null, null, p.label, 0, body.summary || null,
      body.category || null, p.lat, p.lng, "manual_click", zoneId, i + 1, expiresAt, now, now,
      body.food || null, body.food_note || null,
    )),
  ]);

  const { results } = await env.DB.prepare(`SELECT * FROM markers WHERE zone_id = ?1 ORDER BY zone_order`).bind(zoneId).all();
  return json({ markers: (results || []).map(toAdminRow) }, 200, cors);
}

async function adminDeleteZone(request, env, cors, zoneId) {
  if (!isAdmin(request, env)) return json({ detail: "unauthorized" }, 401, cors);
  const { results } = await env.DB.prepare(`SELECT id, natural_key FROM markers WHERE zone_id = ?1`).bind(zoneId).all();
  const rows = results || [];
  if (rows.length) {
    await env.DB.batch([
      ...tombstoneStatements(env, rows, "admin_zone_delete"),
      env.DB.prepare(`DELETE FROM marker_reports WHERE marker_id IN (SELECT id FROM markers WHERE zone_id = ?1)`).bind(zoneId),
      env.DB.prepare(`DELETE FROM markers WHERE zone_id = ?1`).bind(zoneId),
    ]);
  }
  return json({ deleted: rows.length }, 200, cors);
}

/* ---------- 관리 페이지 (GET /admin) ---------- */
// 페이지 자체는 인증 없이 뜬다(로그인 폼 같은 셸) — 데이터 호출마다 Bearer 시크릿을
// 브라우저 localStorage에서 읽어 보낸다. 같은 Worker 오리진이라 CORS 문제 없음.
// 화면 코드는 admin.js에 따로 둔다(2026-10-04, 화면 새단장 — docs/ADMIN_REDESIGN.md).
// 이 파일에는 주소 처리와 데이터 API만 남긴다.
