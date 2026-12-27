// 공식 캠퍼스맵 호스트 페이지에 얹는 Map-It 행사 레이어. 핀 모양(PIN_PATH)과
// 겹침 목록 줄 모양(.mapit-layer-row*)은 실제 서비스 지도 핀·상세 시트 겹침
// 목록(.detail-list-item)과 같게 맞춘다(2026-12-27, 사용자 요청 — "원래
// map-it 사이트에서 쓰던 디자인 그대로"). 색·간격 값은 tokens.css를 그대로
// 불러와서 쓴다(layer-demo.html이 링크).
import { isTodayMapEvent, isZoneEvent, formatTimeRange, PIN_PATH, PIN_VIEWBOX } from '../src/eventFormat.js'

// 오늘 행사를 건물(공식 좌표 우선)로 묶는다. 그룹 키는 building_code, 없으면
// "lat,lng". 그룹 안은 time_start 오름차순, null은 맨 뒤.
export function groupTodayEvents(events, buildings, now = new Date()) {
  const groups = new Map()
  for (const event of events) {
    if (isZoneEvent(event)) continue
    if (!isTodayMapEvent(event, now)) continue

    const official = event.building_code ? buildings[event.building_code] : undefined
    const lat = official?.lat ?? event.lat
    const lng = official?.lng ?? event.lng
    if (lat == null || lng == null) continue

    const key = event.building_code || `${lat},${lng}`
    if (!groups.has(key)) {
      groups.set(key, { key, buildingCode: event.building_code || null, lat, lng, events: [] })
    }
    groups.get(key).events.push(event)
  }

  for (const group of groups.values()) {
    group.events.sort((a, b) => {
      if (a.time_start == null && b.time_start == null) return 0
      if (a.time_start == null) return 1
      if (b.time_start == null) return -1
      return a.time_start < b.time_start ? -1 : a.time_start > b.time_start ? 1 : 0
    })
  }

  return Array.from(groups.values())
}

// 운영 Worker GET /markers를 한 번만 호출한다(폴링 금지, Global Constraints).
// 실패해도 호스트 지도(건물 마커)는 그대로 떠야 하므로 예외를 던지지 않고 []로 돌려준다.
export async function loadGroups(apiBase, buildings, now = new Date(), fetchFn = fetch) {
  let events
  try {
    const res = await fetchFn(`${apiBase}/markers`)
    if (!res.ok) {
      console.warn('[mapit-layer] markers 응답 실패', res.status)
      return []
    }
    events = await res.json()
    if (!Array.isArray(events)) {
      console.warn('[mapit-layer] markers 응답이 배열이 아님')
      return []
    }
  } catch (err) {
    console.warn('[mapit-layer] markers 요청 실패', err)
    return []
  }
  return groupTodayEvents(events, buildings, now)
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
}

// 지도 핀(MapView.jsx dropMarkup과 같은 모양·색 — PIN_PATH, --color-marker-active).
function pinContent(count) {
  const el = document.createElement('div')
  el.className = 'mapit-layer-pin'
  el.innerHTML =
    `<svg viewBox="${PIN_VIEWBOX}" width="28" height="36" overflow="visible" aria-hidden="true">` +
    `<path d="${PIN_PATH}" fill="var(--color-marker-active)" stroke="var(--color-marker-active-ring)" stroke-width="2.5"/>` +
    `</svg>` +
    (count > 1 ? `<span class="mapit-layer-badge">${count}</span>` : '')
  return el
}

// 겹침 목록 패널 — 상세 시트 .detail-list-item과 같은 줄 모양(제목 + 회색 메타 줄 +
// 초록 "원문 보기" 링크).
function panelContent(group) {
  const el = document.createElement('div')
  el.className = 'mapit-layer-panel'
  const list = document.createElement('ul')
  list.className = 'mapit-layer-list'
  list.innerHTML = group.events
    .map((event) => {
      const time = formatTimeRange(event)
      const meta = [time, event.room].filter(Boolean).join(' · ')
      const link = event.source_url
        ? `<a class="mapit-layer-source" href="${escapeHtml(event.source_url)}" target="_blank" rel="noopener">원문 보기</a>`
        : ''
      return (
        `<li class="mapit-layer-row">` +
        `<div class="mapit-layer-row-title">${escapeHtml(event.title || '(제목 없음)')}</div>` +
        (meta ? `<div class="mapit-layer-row-meta">${escapeHtml(meta)}</div>` : '') +
        link +
        `</li>`
      )
    })
    .join('')
  el.appendChild(list)
  return el
}

// Task 4 — 지도 위에 그룹마다 핀 하나를 그린다. 클릭하면 아래에 목록 패널이 펼쳐지고
// (다른 패널은 닫힘), 지도 빈 곳을 클릭하면 닫힌다. setVisible(false)는 전부
// setMap(null)해서 호스트 지도(건물 마커)만 남긴다.
export async function mountMapitLayer(map, { apiBase, buildings, now = new Date() }) {
  const kakao = window.kakao
  const groups = await loadGroups(apiBase, buildings, now)

  const entries = groups.map((group) => {
    const position = new kakao.maps.LatLng(group.lat, group.lng)
    const pinEl = pinContent(group.events.length)
    const pinOverlay = new kakao.maps.CustomOverlay({ position, content: pinEl, yAnchor: 1, zIndex: 10 })
    const panelEl = panelContent(group)
    const panelOverlay = new kakao.maps.CustomOverlay({ position, content: panelEl, yAnchor: 1.1, zIndex: 11 })
    let open = false

    function closePanel() {
      if (!open) return
      open = false
      panelOverlay.setMap(null)
    }
    function openPanel() {
      entries.forEach((e) => e !== entry && e.closePanel())
      open = true
      panelOverlay.setMap(map)
    }
    pinEl.addEventListener('click', (e) => {
      e.stopPropagation()
      open ? closePanel() : openPanel()
    })
    panelEl.addEventListener('click', (e) => e.stopPropagation())

    const entry = { pinOverlay, panelOverlay, closePanel }
    return entry
  })

  kakao.maps.event.addListener(map, 'click', () => entries.forEach((e) => e.closePanel()))

  function setVisible(visible) {
    for (const entry of entries) {
      entry.pinOverlay.setMap(visible ? map : null)
      if (!visible) entry.closePanel()
    }
  }
  setVisible(true)

  const count = groups.reduce((sum, g) => sum + g.events.length, 0)
  return { setVisible, count }
}
