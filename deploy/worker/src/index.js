/**
 * Map-It — Cloudflare Worker
 * 읽기 API + 카포전 현장 사용자 제보. Python/정규식 추출기는 로컬에 있고,
 * 여기는 D1에서 읽고 소량의 제보를 쓰기만 한다. docs/DEPLOYMENT.md
 *
 *   GET  /                       health
 *   GET  /markers                활성 마커 (+ ended_reports 카운트)
 *   GET  /markers/search?q=      부분 일치 검색
 *   POST /markers/:id/report     { kind: ended|moved|wrong, note? }
 *   POST /feedback               { message }
 *   POST /admin/ingest           Bearer INGEST_SECRET — 로컬 push_to_d1.py 전용
 */

const MARKER_COLS = [
  "natural_key", "title", "date_start", "date_end", "time_start", "time_end",
  "is_multiday", "building_code", "building_name", "room", "location_raw",
  "location_changed", "summary", "lat", "lng", "geocode_source", "source_url",
  "expires_at", "created_at", "updated_at",
];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    const cors = corsHeaders(request, env);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    try {
      if (request.method === "GET" && pathname === "/") {
        return json({ status: "ok", service: "map-it-worker" }, 200, cors);
      }
      if (request.method === "GET" && pathname === "/markers") {
        return await listMarkers(env, cors, null);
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
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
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

async function clientHash(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "";
  const ua = request.headers.get("User-Agent") || "";
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip + "|" + ua));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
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

  let expired = false;
  if (kind === "moved") {
    await env.DB.prepare(`UPDATE markers SET location_changed = 1, updated_at = ?2 WHERE id = ?1`).bind(markerId, now).run();
  }
  const endedCount = (await env.DB
    .prepare(`SELECT COUNT(*) AS n FROM marker_reports WHERE marker_id = ?1 AND kind = 'ended'`)
    .bind(markerId).first()).n;
  if (kind === "ended") {
    const threshold = Number(env.ENDED_THRESHOLD || "2");
    if (endedCount >= threshold && marker.expires_at > now) {
      await env.DB.prepare(`UPDATE markers SET expires_at = ?2, updated_at = ?2 WHERE id = ?1`).bind(markerId, now).run();
      expired = true;
    }
  }
  return json({ ok: true, ended_reports: endedCount, expired }, 200, cors);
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

async function adminIngest(request, env, cors) {
  const auth = request.headers.get("Authorization") || "";
  if (!env.INGEST_SECRET || auth !== `Bearer ${env.INGEST_SECRET}`) {
    return json({ detail: "unauthorized" }, 401, cors);
  }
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
  const auth = request.headers.get("Authorization") || "";
  if (!env.INGEST_SECRET || auth !== `Bearer ${env.INGEST_SECRET}`) {
    return json({ detail: "unauthorized" }, 401, cors);
  }
  const sql = what === "reports"
    ? `SELECT r.*, m.title FROM marker_reports r LEFT JOIN markers m ON m.id = r.marker_id ORDER BY r.created_at DESC LIMIT 500`
    : `SELECT * FROM feedback ORDER BY created_at DESC LIMIT 500`;
  const { results } = await env.DB.prepare(sql).all();
  return json(results || [], 200, cors);
}
