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

// 카포전 현장 제보 — kind: "ended" | "moved". docs/FRONTEND_POKA.md §1-2.
export function reportMarker(markerId, kind) {
  return fetch(`${BASE}/markers/${markerId}/report`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind }),
  }).then(handle)
}

// 의견 보내기(지도 우하단 버튼). docs/FRONTEND_POKA.md §1-4.
export function sendFeedback(message) {
  return fetch(`${BASE}/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message }),
  }).then(handle)
}

// SUS(System Usability Scale) 현장 설문 — /survey 페이지. 인증 불필요, 카포전
// 카톡 링크로 배포(2026-09-17, 백엔드 요청).
export function submitSusSurvey(payload) {
  return fetch(`${BASE}/survey/sus`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }).then(handle)
}
