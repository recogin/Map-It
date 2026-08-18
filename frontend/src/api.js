// frontend/src/api.js
// Map-It 백엔드(api/main.py) 호출 클라이언트.
// vite.config.js의 프록시로 /api → http://localhost:8000 이 연결되어 있어서
// CORS 설정 없이 개발 가능. (백엔드 자체에도 localhost:5173 CORS 허용은 이미 돼있음
// — 프록시를 안 거치고 직접 fetch해도 동작함.)

const BASE = '/api'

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
