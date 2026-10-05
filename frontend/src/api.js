// frontend/src/api.js
// Map-It 백엔드 호출 클라이언트.
// 로컬: VITE_API_BASE 없으면 '/api' → vite.config.js 프록시(→ FastAPI).
// 배포(Pages): VITE_API_BASE = 배포된 Cloudflare Worker URL
//   (deploy/worker/src/index.js — GET /markers, /search, POST report/feedback).
//   응답 형태는 FastAPI와 1:1 (id, ended_reports 포함).

const BASE = import.meta.env.VITE_API_BASE ?? '/api'

async function handle(res) {
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.detail || `요청 실패 (${res.status})`)
  }
  return res.json()
}

export function getMarkers() {
  return fetch(`${BASE}/markers`).then(handle)
}

export function searchMarkers(q) {
  return fetch(`${BASE}/markers/search?q=${encodeURIComponent(q)}`).then(handle)
}

export function analyze({ url, text }) {
  return fetch(`${BASE}/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: url || undefined, text: text || undefined }),
  }).then(handle)
}

// S4-b — 지오코딩 실패로 좌표가 비어있는 마커에 사용자가 입력한 건물명/코드를 반영.
export function updateMarkerLocation(markerId, location) {
  return fetch(`${BASE}/markers/${markerId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ location }),
  }).then(handle)
}

// 현장 제보 — kind: "ended" | "moved". note는 500자에서 잘린다(서버).
export function reportMarker(markerId, kind, note) {
  return fetch(`${BASE}/markers/${markerId}/report`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, note: note || undefined }),
  }).then(handle)
}

// "특별 기간" 배너/마커색 — 평소엔 비활성({active:false}), 축제·대회 기간에만
// admin이 설정(2026-10-02). 실패해도 핵심 기능이 아니라 비활성으로 취급한다.
export function getSpecialPeriod() {
  return fetch(`${BASE}/special-period`)
    .then(handle)
    .catch(() => ({ active: false }))
}

// 의견 보내기(지도 우하단 버튼). docs/FRONTEND_POKA.md §1-4.
export function sendFeedback(message) {
  return fetch(`${BASE}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
  }).then(handle)
}

// 행사 제보 — 공지 원문을 제출 큐에 넣는다(docs/IMPLEMENTATION.md §4-10). 바로 지도에
// 올라가지 않고 매시 한 번 처리된다. email을 남기면 처리 결과가 메일로 간다.
// Worker 전용 — 로컬 FastAPI에는 이 엔드포인트가 없어 실패 화면이 뜬다.
export function submitEvent({ text, email }) {
  return fetch(`${BASE}/submissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, email: email || undefined }),
  }).then(handle)
}
