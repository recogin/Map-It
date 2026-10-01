/**
 * Map-It — Cloudflare Worker
 * 읽기 API + 카포전 현장 사용자 제보 + 관리 도구. Python/정규식 추출기는 로컬에 있고,
 * 여기는 D1에서 읽고 소량의 제보를 쓰기만 한다. docs/DEPLOYMENT.md
 *
 *   GET    /                          health
 *   GET    /markers                   활성 마커 (+ ended_reports 카운트)
 *   GET    /markers/search?q=         부분 일치 검색
 *   POST   /markers/:id/report        { kind: ended|moved|wrong, note? }
 *   POST   /feedback                  { message }
 *   POST   /admin/ingest              Bearer INGEST_SECRET — 로컬 push_to_d1.py / push_kapo_venues.py 전용
 *   GET    /admin/reports             Bearer — 현장 제보 조회 (pull_reports.py, /admin 페이지)
 *   GET    /admin/feedback            Bearer — 의견 조회
 *   GET    /admin/markers             Bearer — 전체 마커 조회(만료 무관, 결과 입력용)
 *   POST   /admin/markers/:id/resolve Bearer — 그 마커의 제보 전부 삭제 + location_changed 해제
 *   POST   /admin/markers/:id/result  Bearer — { result: kaist|postech|null } 경기 결과 설정(카포전 깃발)
 *   DELETE /admin/reports/:id         Bearer — 제보 1건만 삭제(moved 마지막 1건이면 location_changed도 해제)
 *   DELETE /admin/feedback/:id        Bearer — 의견 1건 삭제(처리완료)
 *   DELETE /admin/markers/:id         Bearer — 마커 1건 완전 삭제(제보도 같이 정리) — 스케줄
 *                                     구조 변경으로 natural_key가 아예 없어진 옛 마커 정리용
 *   POST   /survey/sus                { q1..q10: 1-5, affiliation, tlx_mental..tlx_frustration: 0-100, comment? }
 *                                     — SUS + Raw NASA-TLX 통합 설문(익명, 인증 불필요). docs/SURVEY_INSTRUMENT.md 참고
 *   GET    /admin/survey/sus          Bearer — SUS/TLX 원본 응답 + 평균 점수 조회
 *   DELETE /admin/survey/sus/:id      Bearer — 잘못 들어온 응답(테스트 등) 1건 삭제
 *   GET    /admin/active-users        Bearer — 최근 90초 내 GET /markers를 부른 client_hash 수(현재 접속자 근사치)
 *   GET    /admin/hourly-visits       Bearer — KST 시간대별 순방문자 수(그래프용)
 *   POST   /admin/purge-expired       Bearer — expires_at이 PURGE_GRACE_DAYS일 전보다 오래된 마커(+제보) 완전 삭제.
 *                                     수동 실행용 — 실제로는 scheduled()가 매일 자동 실행함(§PURGE_GRACE_DAYS)
 *   POST   /submissions               { text?, url?, email? } — 사용자 제출 큐(POST /analyze 복구,
 *                                     docs/IMPLEMENTATION.md §4-10). 인증 불필요. { token } 반환
 *   GET    /submissions/:token        공개 — 그 제출의 { status, result, created_at } 조회
 *   GET    /admin/submissions/pending Bearer — 대기 중(pending) 제출 목록(scripts/process_submissions.py 전용)
 *   GET    /admin/submissions         Bearer — 최근 제출 전체(상태 무관, admin 페이지 모니터링용)
 *   POST   /admin/submissions/:id/result Bearer — { status: done|failed, result? } 처리 결과 반영
 *   DELETE /admin/submissions/:id     Bearer — 제출 1건 삭제(스팸/테스트 정리용)
 *   GET    /special-period            공개 — 활성 중인 특별 기간(축제 등) 배너/마커색.
 *                                     비활성이면 { active: false }만
 *   GET    /admin/special-period      Bearer — 현재 설정값 그대로(활성 무관, admin 편집용)
 *   POST   /admin/special-period      Bearer — { name, start_date, end_date, marker_color? } 설정
 *   DELETE /admin/special-period      Bearer — 설정 해제
 *   GET    /admin                     관리 웹 페이지 (데이터 호출은 위 Bearer 엔드포인트로)
 */

// 일부러 "result"는 안 넣는다 — 스케줄 재업로드(push_kapo_venues.py 재실행)가
// 일어나도 admin이 넣어둔 경기 결과가 덮어써지지 않게, 그 컬럼은 /admin/markers/:id/result
// 로만 건드린다(§경기 결과).
const MARKER_COLS = [
  "natural_key", "title", "date_start", "date_end", "time_start", "time_end",
  "is_multiday", "building_code", "building_name", "room", "location_raw",
  "location_changed", "summary", "lat", "lng", "geocode_source", "source_url",
  "expires_at", "created_at", "updated_at",
];

// 종료된 행사는 사이트에서 내려간 뒤(=expires_at 지남)에도 이 유예기간 동안은
// DB에 남겨둔다 — 오탐/실수로 너무 이르게 사라진 걸 admin이 확인·복구할 시간
// (2026-09-30, "행사 종료 3일 뒤 완전 삭제" 정책). D1은 자체 time-travel
// 백업(기본 30일)도 있어서 그 안엔 실수로 지워도 되돌릴 여지가 있음.
const PURGE_GRACE_DAYS = 3;

async function purgeExpiredMarkers(env) {
  const cutoff = new Date(Date.now() - PURGE_GRACE_DAYS * 86400000).toISOString();
  const { results } = await env.DB
    .prepare(`SELECT id FROM markers WHERE expires_at <= ?1`)
    .bind(cutoff)
    .all();
  const ids = (results || []).map((r) => r.id);
  if (ids.length === 0) return 0;
  const placeholders = ids.map((_, i) => `?${i + 1}`).join(",");
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM marker_reports WHERE marker_id IN (${placeholders})`).bind(...ids),
    env.DB.prepare(`DELETE FROM markers WHERE id IN (${placeholders})`).bind(...ids),
  ]);
  return ids.length;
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

export default {
  // 매일 자동 실행(wrangler.jsonc의 triggers.crons) — 유예기간 지난 만료 마커,
  // 처리 끝난 지 오래된 제출을 물리적으로 지운다. 수동으로도
  // POST /admin/purge-expired로 마커 쪽만 같은 함수를 부를 수 있음.
  async scheduled(event, env, ctx) {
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
        return new Response(ADMIN_HTML, {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
        });
      }
      if (request.method === "GET" && pathname === "/markers") {
        // 프론트가 이미 45초마다 이 엔드포인트를 폴링 중이라, 그 트래픽에 얹어서
        // "현재 접속자" 하트비트를 기록한다(§adminActiveUsers). 응답 지연 없이
        // 백그라운드로 — waitUntil이라 실패해도 /markers 응답엔 영향 없음.
        ctx.waitUntil(recordHeartbeat(env, request));
        return await listMarkers(env, cors, null);
      }
      if (request.method === "GET" && pathname === "/admin/active-users") {
        return await adminActiveUsers(request, env, cors);
      }
      if (request.method === "GET" && pathname === "/admin/hourly-visits") {
        return await adminHourlyVisits(request, env, cors);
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
        return await listMarkers(env, cors, q);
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
      return json({ detail: "not found" }, 404, cors);
    } catch (err) {
      return json({ detail: `서버 오류: ${err.message}` }, 500, cors);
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
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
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

function isAdmin(request, env) {
  const auth = request.headers.get("Authorization") || "";
  return Boolean(env.INGEST_SECRET) && auth === `Bearer ${env.INGEST_SECRET}`;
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

async function recordHeartbeat(env, request) {
  const ch = await clientHash(request);
  const now = new Date();
  await Promise.all([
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
  ]);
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

function rowToEvent(r) {
  return {
    id: r.id,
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
    lat: r.lat,
    lng: r.lng,
    geocode_source: r.geocode_source,
    source_url: r.source_url,
    ended_reports: r.ended_reports || 0,
    result: r.result || null, // kaist | postech | null — admin에서만 설정(§경기 결과)
  };
}

/* ---------- endpoints ---------- */

async function listMarkers(env, cors, q) {
  const now = new Date().toISOString();
  let sql =
    `SELECT m.*, ` +
    `(SELECT COUNT(*) FROM marker_reports r WHERE r.marker_id = m.id AND r.kind = 'ended') AS ended_reports ` +
    `FROM markers m WHERE m.expires_at > ?1`;
  const binds = [now];
  if (q) {
    sql += ` AND (m.title LIKE ?2 OR m.building_name LIKE ?2 OR m.room LIKE ?2 OR m.location_raw LIKE ?2)`;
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
// 추출하지 않고 D1에 pending으로 쌓아두면 scripts/process_submissions.py가
// GitHub Actions에서 매시 가져가 처리한다. 공개 엔드포인트라 입력 자체는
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
  const { results } = await env.DB
    .prepare(
      `SELECT id, text, url, email, created_at FROM submissions
       WHERE status = 'pending' ORDER BY created_at ASC LIMIT 50`,
    )
    .all();
  return json(results || [], 200, cors);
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
  const result = body.result ? String(body.result).trim().slice(0, 500) : null;
  await env.DB
    .prepare(`UPDATE submissions SET status = ?2, result = ?3, processed_at = ?4 WHERE id = ?1`)
    .bind(id, status, result, new Date().toISOString())
    .run();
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

  const placeholders = MARKER_COLS.map((_, i) => `?${i + 1}`).join(", ");
  const updates = MARKER_COLS.filter((c) => c !== "natural_key")
    .map((c) => `${c} = excluded.${c}`).join(", ");
  const sql =
    `INSERT INTO markers (${MARKER_COLS.join(", ")}) VALUES (${placeholders}) ` +
    `ON CONFLICT(natural_key) DO UPDATE SET ${updates}`;

  const now = new Date().toISOString();
  const stmts = markers.map((m) => {
    const vals = MARKER_COLS.map((c) => {
      if (c === "created_at" || c === "updated_at") return m[c] || now;
      if (c === "is_multiday" || c === "location_changed") return m[c] ? 1 : 0;
      return m[c] ?? null;
    });
    return env.DB.prepare(sql).bind(...vals);
  });
  await env.DB.batch(stmts);
  return json({ upserted: markers.length }, 200, cors);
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
  return json((results || []).map(rowToEvent), 200, cors);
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
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM marker_reports WHERE marker_id = ?1`).bind(id),
    env.DB.prepare(`DELETE FROM markers WHERE id = ?1`).bind(id),
  ]);
  return json({ ok: true }, 200, cors);
}

/* ---------- 관리 페이지 (GET /admin) ---------- */
// 페이지 자체는 인증 없이 뜬다(로그인 폼 같은 셸) — 데이터 호출마다 Bearer 시크릿을
// 브라우저 localStorage에서 읽어 보낸다. 같은 Worker 오리진이라 CORS 문제 없음.
const ADMIN_HTML = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Map-It 관리</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin:0; font-family: -apple-system, "Noto Sans KR", sans-serif; background:#F1F2F3; color:#121417; }
  header { padding:16px 20px; background:#fff; border-bottom:1px solid #D9D8D4; position:sticky; top:0; }
  header h1 { font-size:16px; margin:0 0 4px; }
  header p { font-size:12px; color:#676C73; margin:0; }
  main { padding:16px; max-width:640px; margin:0 auto; }
  .auth-box { background:#fff; border-radius:12px; padding:12px; margin-bottom:16px; display:flex; gap:8px; box-shadow:0 1px 3px rgba(18,20,23,.08); }
  .auth-box input { flex:1; min-width:0; padding:10px 12px; border:1px solid #D9D8D4; border-radius:8px; font-size:14px; }
  button { font-family:inherit; font-size:13px; font-weight:600; padding:8px 14px; border:none; border-radius:8px; background:#0E8A4C; color:#fff; cursor:pointer; }
  button:hover { opacity:.9; }
  section { margin-bottom:24px; }
  section h2 { font-size:14px; color:#373D47; margin:0 0 8px; }
  .card { background:#fff; border-radius:12px; padding:14px 16px; margin-bottom:10px; box-shadow:0 1px 3px rgba(18,20,23,.08); }
  .card-row { display:flex; justify-content:space-between; align-items:flex-start; gap:12px; }
  .card-title { font-size:14px; font-weight:700; word-break:break-word; }
  .card-meta { font-size:12px; color:#676C73; margin-top:4px; }
  .badge { display:inline-block; font-size:11px; font-weight:700; padding:2px 8px; border-radius:999px; background:#FEF3C7; color:#B45309; margin-right:6px; }
  .badge--moved { background:#F1F2F3; color:#6B7178; }
  .empty { font-size:13px; color:#676C73; text-align:center; padding:24px; }
  .status { font-size:12px; color:#676C73; font-weight:400; }
  .report-list { list-style:none; margin:10px 0 0; padding:10px 0 0; border-top:1px solid #EEEDE9; }
  .report-row { display:flex; justify-content:space-between; align-items:center; gap:10px; padding:4px 0; font-size:12px; }
  .report-row .btn-cancel { background:none; color:#B42318; border:1px solid #F3D2CD; padding:3px 10px; font-size:11px; font-weight:600; }
  .btn-secondary { background:#fff; color:#373D47; border:1px solid #D9D8D4; }
  .result-row { display:flex; justify-content:space-between; align-items:center; gap:10px; }
  .result-actions { display:flex; gap:6px; flex-wrap:wrap; }
  .btn-kaist { background:#fff; color:#1D4ED8; border:1px solid #BFDBFE; }
  .btn-kaist.active { background:#1D4ED8; color:#fff; border-color:#1D4ED8; }
  .btn-postech { background:#fff; color:#B91C1C; border:1px solid #FECACA; }
  .btn-postech.active { background:#B91C1C; color:#fff; border-color:#B91C1C; }
  .btn-clear { background:none; color:#676C73; border:1px solid #D9D8D4; }
  .hourly-chart { display:flex; align-items:flex-end; gap:3px; height:120px; margin-top:20px; }
  .hourly-bar { flex:1; min-height:2px; background:#1D4ED8; border-radius:3px 3px 0 0; position:relative; }
  .hourly-bar-count { position:absolute; top:-16px; left:0; right:0; text-align:center; font-size:10px; color:#121417; }
  .hourly-bar-label { position:absolute; bottom:-18px; left:0; right:0; text-align:center; font-size:9px; color:#676C73; white-space:nowrap; }
</style>
</head>
<body>
<header>
  <h1>Map-It 관리</h1>
  <p>현장 제보 · 의견 처리 — 개발자용, docs/DEPLOYMENT.md</p>
  <p>현재 접속자 <strong id="activeUsers">-</strong>명</p>
  <button id="purgeBtn" class="btn-clear" type="button">만료 마커 정리(3일 지난 것)</button>
</header>
<main>
  <div class="auth-box">
    <input id="secret" type="password" placeholder="관리자 시크릿(INGEST_SECRET)" />
    <button id="loadBtn">불러오기</button>
  </div>
  <section>
    <h2>특별 기간 <span id="specialPeriodStatus" class="status"></span></h2>
    <div class="auth-box" style="flex-wrap:wrap;">
      <input id="spName" placeholder="이름(예: 카포전)" style="flex:1 1 160px;" />
      <input id="spStart" type="date" style="flex:1 1 120px;" />
      <input id="spEnd" type="date" style="flex:1 1 120px;" />
      <input id="spColor" type="color" value="#1D4ED8" style="flex:0 0 48px;" />
      <button id="spSaveBtn">저장</button>
      <button id="spClearBtn" class="btn-clear">해제</button>
    </div>
  </section>
  <section>
    <h2>제보 <span id="reportCount" class="status"></span></h2>
    <div id="reports"><p class="empty">시크릿을 입력하고 "불러오기"를 눌러주세요.</p></div>
  </section>
  <section>
    <h2>의견 <span id="feedbackCount" class="status"></span></h2>
    <div id="feedback"></div>
  </section>
  <section>
    <h2>경기 결과 <span class="status">— 제목에 종목명 들어간 마커만 표시</span></h2>
    <div id="results"></div>
  </section>
  <section>
    <h2>SUS 설문 <span id="susSummary" class="status"></span></h2>
    <div id="sus"></div>
  </section>
  <section>
    <h2>시간대별 방문자 <span id="hourlySummary" class="status"></span></h2>
    <div id="hourlyChart" class="hourly-chart"></div>
  </section>
  <section>
    <h2>사용자 제출 큐 <span id="submissionCount" class="status"></span></h2>
    <div id="submissions"></div>
  </section>
</main>
<script>
  const LS_KEY = "mapit_admin_secret";

  function authHeaders() {
    return { Authorization: "Bearer " + (localStorage.getItem(LS_KEY) || "") };
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function formatTime(iso) {
    if (!iso) return "";
    return new Date(iso).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  function groupByMarker(reports) {
    const m = new Map();
    reports.forEach(function (r) {
      if (!m.has(r.marker_id)) m.set(r.marker_id, []);
      m.get(r.marker_id).push(r);
    });
    return m;
  }

  const KIND_LABEL = { ended: "종료", moved: "장소변경", wrong: "정보오류" };
  // 결과 입력 대상 — "경기"성 마커만 골라낸다(개막식·부스·공연엔 승패가 없음).
  // 카테고리 컬럼이 따로 없어서 프론트 필터 칩과 같은 방식(제목 키워드)으로 추린다.
  const GAME_TITLE_RE = /축구|야구|농구|e-Sports|과학퀴즈|해킹|AI/i;

  async function loadAll() {
    const secret = document.getElementById("secret").value.trim();
    if (secret) localStorage.setItem(LS_KEY, secret);

    const [reportsRes, feedbackRes, markersRes, susRes, hourlyRes, submissionsRes] = await Promise.all([
      fetch("/admin/reports", { headers: authHeaders() }),
      fetch("/admin/feedback", { headers: authHeaders() }),
      fetch("/admin/markers", { headers: authHeaders() }),
      fetch("/admin/survey/sus", { headers: authHeaders() }),
      fetch("/admin/hourly-visits", { headers: authHeaders() }),
      fetch("/admin/submissions", { headers: authHeaders() }),
    ]);
    if ([reportsRes, feedbackRes, markersRes, susRes, hourlyRes, submissionsRes].some(function (r) { return r.status === 401; })) {
      alert("시크릿이 틀렸거나 없어요.");
      return;
    }
    renderReports(await reportsRes.json());
    renderFeedback(await feedbackRes.json());
    renderResults((await markersRes.json()).filter(function (m) { return GAME_TITLE_RE.test(m.title); }));
    renderSus(await susRes.json());
    renderHourly(await hourlyRes.json());
    renderSubmissions(await submissionsRes.json());
    loadActiveUsers();
    loadSpecialPeriod();
  }

  const SUBMISSION_STATUS_LABEL = { pending: "대기 중", done: "완료", failed: "실패" };

  function renderSubmissions(rows) {
    const el = document.getElementById("submissions");
    document.getElementById("submissionCount").textContent = rows.length
      ? "(" + rows.length + "건, 대기 " + rows.filter(function (r) { return r.status === "pending"; }).length + "건)"
      : "";
    if (!rows.length) { el.innerHTML = '<p class="empty">제출 없음</p>'; return; }
    el.innerHTML = "";
    rows.forEach(function (r) {
      const card = document.createElement("div");
      card.className = "card result-row";
      card.innerHTML =
        '<div><div class="card-title">[' + (SUBMISSION_STATUS_LABEL[r.status] || r.status) + '] ' +
        escapeHtml((r.text || r.url || "").slice(0, 60)) + '</div>' +
        '<div class="card-meta">' +
        (r.email ? escapeHtml(r.email) + " · " : "") +
        (r.result ? escapeHtml(r.result) + " · " : "") +
        formatTime(r.created_at) +
        "</div></div>" +
        '<button class="btn-clear">삭제</button>';
      card.querySelector("button").addEventListener("click", function () { deleteSubmission(r.id); });
      el.appendChild(card);
    });
  }

  async function deleteSubmission(id) {
    const res = await fetch("/admin/submissions/" + id, { method: "DELETE", headers: authHeaders() });
    if (!res.ok) { alert("실패했어요."); return; }
    loadAll();
  }

  function renderHourly(data) {
    const el = document.getElementById("hourlyChart");
    const hours = data.hours || [];
    document.getElementById("hourlySummary").textContent = hours.length
      ? "(누적 " + hours.reduce(function (s, h) { return s + h.n; }, 0) + "명·시간대)"
      : "";
    if (!hours.length) { el.innerHTML = '<p class="empty">데이터 없음</p>'; return; }
    const max = Math.max.apply(null, hours.map(function (h) { return h.n; }));
    el.innerHTML = "";
    hours.forEach(function (h) {
      const bar = document.createElement("div");
      bar.className = "hourly-bar";
      bar.style.height = Math.max(2, (h.n / max) * 100) + "%";
      const label = h.hour_bucket.slice(8, 10) + "일 " + h.hour_bucket.slice(11, 13) + "시";
      bar.innerHTML =
        '<span class="hourly-bar-count">' + h.n + '</span>' +
        '<span class="hourly-bar-label">' + label + '</span>';
      el.appendChild(bar);
    });
  }

  async function loadActiveUsers() {
    const res = await fetch("/admin/active-users", { headers: authHeaders() });
    if (!res.ok) return;
    const data = await res.json();
    document.getElementById("activeUsers").textContent = data.count;
  }

  // 수동 새로고침 없이도 살아있게 — 시크릿이 저장돼 있을 때만 조용히 갱신.
  setInterval(function () {
    if (localStorage.getItem(LS_KEY)) loadActiveUsers();
  }, 20000);

  // 매일 자동으로도 도는데(scheduled cron), 수동으로 지금 바로 돌리고 싶을 때용.
  document.getElementById("purgeBtn").addEventListener("click", async function () {
    const res = await fetch("/admin/purge-expired", { method: "POST", headers: authHeaders() });
    if (!res.ok) { alert("실패했어요. 시크릿을 확인해주세요."); return; }
    const data = await res.json();
    alert("만료 " + data.grace_days + "일 지난 마커 " + data.purged + "건 삭제했어요.");
    loadAll();
  });

  async function loadSpecialPeriod() {
    const res = await fetch("/admin/special-period", { headers: authHeaders() });
    if (!res.ok) return;
    const data = await res.json();
    document.getElementById("spName").value = data.name || "";
    document.getElementById("spStart").value = data.start_date || "";
    document.getElementById("spEnd").value = data.end_date || "";
    document.getElementById("spColor").value = data.marker_color || "#1D4ED8";
    document.getElementById("specialPeriodStatus").textContent = data.name
      ? "(" + data.name + " · " + data.start_date + " ~ " + data.end_date + ")"
      : "(설정 없음)";
  }

  document.getElementById("spSaveBtn").addEventListener("click", async function () {
    const body = {
      name: document.getElementById("spName").value.trim(),
      start_date: document.getElementById("spStart").value,
      end_date: document.getElementById("spEnd").value,
      marker_color: document.getElementById("spColor").value,
    };
    const res = await fetch("/admin/special-period", {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json" }, authHeaders()),
      body: JSON.stringify(body),
    });
    if (!res.ok) { alert("실패했어요. 이름·시작일·종료일을 확인해주세요."); return; }
    loadSpecialPeriod();
  });

  document.getElementById("spClearBtn").addEventListener("click", async function () {
    if (!confirm("특별 기간 설정을 해제할까요?")) return;
    await fetch("/admin/special-period", { method: "DELETE", headers: authHeaders() });
    loadSpecialPeriod();
  });

  var AFFILIATION_LABELS = {
    kaist_undergrad: "KAIST 학부생",
    kaist_grad: "KAIST 대학원생",
    postech_undergrad: "POSTECH 학부생",
    postech_grad: "POSTECH 대학원생",
    staff: "교직원",
    visitor: "기타 방문자",
  };

  function renderSus(data) {
    const el = document.getElementById("sus");
    document.getElementById("susSummary").textContent = data.count
      ? "(" + data.count + "건, 평균 SUS " + data.average_sus_score + "점/100" +
        (data.average_tlx_score != null ? ", 평균 TLX " + data.average_tlx_score + "점/100" : "") + ")"
      : "";
    if (!data.count) { el.innerHTML = '<p class="empty">응답 없음</p>'; return; }
    el.innerHTML = "";
    data.responses.forEach(function (r) {
      const card = document.createElement("div");
      card.className = "card result-row";
      card.innerHTML =
        '<div><div class="card-title">SUS ' + r.sus_score + '점' +
        (r.tlx_score != null ? " · TLX " + r.tlx_score + "점" : "") +
        (r.affiliation ? " · " + (AFFILIATION_LABELS[r.affiliation] || r.affiliation) : "") +
        '</div>' +
        '<div class="card-meta">' +
        [r.q1, r.q2, r.q3, r.q4, r.q5, r.q6, r.q7, r.q8, r.q9, r.q10].join(", ") +
        (r.comment ? " · " + escapeHtml(r.comment) : "") +
        "</div>" +
        '<div class="card-meta">' + formatTime(r.created_at) + "</div></div>" +
        '<button class="btn-clear">삭제</button>';
      card.querySelector("button").addEventListener("click", function () { deleteSus(r.id); });
      el.appendChild(card);
    });
  }

  async function deleteSus(id) {
    const res = await fetch("/admin/survey/sus/" + id, { method: "DELETE", headers: authHeaders() });
    if (!res.ok) { alert("실패했어요."); return; }
    loadAll();
  }

  function renderResults(markers) {
    const el = document.getElementById("results");
    if (!markers.length) { el.innerHTML = '<p class="empty">경기 마커 없음</p>'; return; }
    el.innerHTML = "";
    markers.forEach(function (m) {
      const card = document.createElement("div");
      card.className = "card result-row";
      const timeLabel = (m.date_start || "") + (m.time_start ? " " + m.time_start : "");
      card.innerHTML =
        '<div><div class="card-title">' + escapeHtml(m.title) + "</div>" +
        '<div class="card-meta">' + escapeHtml(timeLabel) + "</div></div>" +
        '<div class="result-actions">' +
        '<button class="btn-kaist' + (m.result === "kaist" ? " active" : "") + '">카이스트 승리</button>' +
        '<button class="btn-postech' + (m.result === "postech" ? " active" : "") + '">포스텍 승리</button>' +
        '<button class="btn-clear">결과 없음</button>' +
        "</div>";
      const [kaistBtn, postechBtn, clearBtn] = card.querySelectorAll("button");
      kaistBtn.addEventListener("click", function () { setResult(m.id, "kaist"); });
      postechBtn.addEventListener("click", function () { setResult(m.id, "postech"); });
      clearBtn.addEventListener("click", function () { setResult(m.id, null); });
      el.appendChild(card);
    });
  }

  async function setResult(markerId, result) {
    const res = await fetch("/admin/markers/" + markerId + "/result", {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json" }, authHeaders()),
      body: JSON.stringify({ result: result }),
    });
    if (!res.ok) { alert("실패했어요."); return; }
    loadAll();
  }

  function renderReports(reports) {
    const el = document.getElementById("reports");
    document.getElementById("reportCount").textContent = reports.length ? "(" + reports.length + "건)" : "";
    if (!reports.length) { el.innerHTML = '<p class="empty">제보 없음</p>'; return; }
    const groups = groupByMarker(reports);
    el.innerHTML = "";
    groups.forEach(function (items, markerId) {
      const title = items[0].title || ("#" + markerId);
      const endedN = items.filter(function (r) { return r.kind === "ended"; }).length;
      const movedN = items.filter(function (r) { return r.kind === "moved"; }).length;
      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML =
        '<div class="card-row"><div>' +
        '<div class="card-title">' + escapeHtml(title) + "</div>" +
        '<div class="card-meta">' +
        (endedN ? '<span class="badge">종료 제보 ' + endedN + "건</span>" : "") +
        (movedN ? '<span class="badge badge--moved">장소변경 ' + movedN + "건</span>" : "") +
        "</div>" +
        '<div class="card-meta">marker #' + markerId + " · 최근 " + formatTime(items[0].created_at) + "</div>" +
        '</div><button class="btn-secondary">전체 초기화</button></div>' +
        '<ul class="report-list"></ul>';
      card.querySelector("button").addEventListener("click", function () { resolveMarker(markerId); });
      const list = card.querySelector(".report-list");
      items.forEach(function (r) {
        const row = document.createElement("li");
        row.className = "report-row";
        row.innerHTML =
          "<span>" + (KIND_LABEL[r.kind] || r.kind) + (r.note ? " · " + escapeHtml(r.note) : "") +
          " · " + formatTime(r.created_at) + "</span>" +
          '<button class="btn-cancel">취소</button>';
        row.querySelector("button").addEventListener("click", function () { cancelReport(r.id); });
        list.appendChild(row);
      });
      el.appendChild(card);
    });
  }

  function renderFeedback(items) {
    const el = document.getElementById("feedback");
    document.getElementById("feedbackCount").textContent = items.length ? "(" + items.length + "건)" : "";
    if (!items.length) { el.innerHTML = '<p class="empty">의견 없음</p>'; return; }
    el.innerHTML = "";
    items.forEach(function (f) {
      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML =
        '<div class="card-row"><div>' +
        '<div class="card-title">' + escapeHtml(f.message) + "</div>" +
        '<div class="card-meta">' + formatTime(f.created_at) + "</div>" +
        "</div><button>처리완료</button></div>";
      card.querySelector("button").addEventListener("click", function () { deleteFeedback(f.id); });
      el.appendChild(card);
    });
  }

  async function resolveMarker(markerId) {
    if (!confirm("이 마커의 제보를 전부 초기화할까요? (장소변경 플래그도 해제)")) return;
    const res = await fetch("/admin/markers/" + markerId + "/resolve", { method: "POST", headers: authHeaders() });
    if (!res.ok) { alert("실패했어요."); return; }
    loadAll();
  }

  // 제보 1건만 취소(예: 종료는 남기고 잘못 눌린 장소변경만, 또는 여러 종료 제보 중 하나만).
  async function cancelReport(id) {
    const res = await fetch("/admin/reports/" + id, { method: "DELETE", headers: authHeaders() });
    if (!res.ok) { alert("실패했어요."); return; }
    loadAll();
  }

  async function deleteFeedback(id) {
    const res = await fetch("/admin/feedback/" + id, { method: "DELETE", headers: authHeaders() });
    if (!res.ok) { alert("실패했어요."); return; }
    loadAll();
  }

  document.getElementById("loadBtn").addEventListener("click", loadAll);

  var saved = localStorage.getItem(LS_KEY);
  if (saved) {
    document.getElementById("secret").value = saved;
    loadAll();
  }
</script>
</body>
</html>`;
