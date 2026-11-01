// frontend/src/filterState.js
// F21(2026-10-25) 분류 칩·내 관심 필터로 시작한 로컬 상태 저장소. F25(2026-11-01,
// 사용자 확정 "기억할 수 있는 건 다 기억해서 직전 상태로")에서 하나의 키
// `mapit:state`로 넓혔다 — 필터 + 마지막 탭 + 일정 범위 + 지도 위치까지 같이.
// 검색 결과에는 필터를 안 건다(spec 명시).

import { isZoneEvent, hasFood, CATEGORY_CHIPS } from './eventFormat'

const KEY = 'mapit:state'
const VERSION = 1

const DEFAULT_FILTER = { cats: [], food: false, zones: true }
const VALID_TABS = ['map', 'agenda', 'report']
const VALID_SCOPES = ['week', 'all']
const VALID_CAT_KEYS = CATEGORY_CHIPS.map((c) => c.key) // null("기타") 포함

// 12시간 안에 다시 열 때만 지도 위치를 복원(F25 part3 확정) — 오래 지나면 기본 위치.
const MAP_POSITION_MAX_AGE_MS = 12 * 60 * 60 * 1000

function sanitizeFilter(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_FILTER }
  return {
    cats: Array.isArray(raw.cats) ? raw.cats.filter((c) => VALID_CAT_KEYS.includes(c)) : [],
    food: !!raw.food,
    zones: raw.zones !== false,
  }
}

function sanitizeMap(raw) {
  if (!raw || typeof raw.lat !== 'number' || typeof raw.lng !== 'number' || typeof raw.level !== 'number') return null
  if (typeof raw.savedAt !== 'number' || Date.now() - raw.savedAt > MAP_POSITION_MAX_AGE_MS) return null
  return { lat: raw.lat, lng: raw.lng, level: raw.level, savedAt: raw.savedAt }
}

// 판 번호가 다르거나 모르는 값이 섞여 있으면 그 항목만(또는 판이 다르면 전부) 버리고
// 기본값 — 분류 체계가 또 바뀌어도 꺼진 것처럼 보이는 채 안 풀리는 버그(F25 part2) 방지.
function readState() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return defaultState()
    const parsed = JSON.parse(raw)
    if (parsed.v !== VERSION) return defaultState()
    return {
      v: VERSION,
      filter: sanitizeFilter(parsed.filter),
      tab: VALID_TABS.includes(parsed.tab) ? parsed.tab : 'map',
      agendaScope: VALID_SCOPES.includes(parsed.agendaScope) ? parsed.agendaScope : 'week',
      map: sanitizeMap(parsed.map),
    }
  } catch {
    return defaultState()
  }
}

// 옛 `mapit:filter` 키(F21)는 한 번만 읽어서 옮기고 지운다(F25 part3 확정).
function readLegacyFilter() {
  try {
    const raw = localStorage.getItem('mapit:filter')
    localStorage.removeItem('mapit:filter')
    return raw ? sanitizeFilter(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

function defaultState() {
  return { v: VERSION, filter: readLegacyFilter() ?? { ...DEFAULT_FILTER }, tab: 'map', agendaScope: 'week', map: null }
}

function writeState(patch) {
  try {
    const next = { ...readState(), ...patch }
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // 저장 막힌 환경(프라이빗 모드 등) — 이번 방문 동안만 메모리 상태로 동작
  }
}

export function readFilter() {
  return readState().filter
}

export function writeFilter(filter) {
  writeState({ filter })
}

export function readTab() {
  return readState().tab
}

export function writeTab(tab) {
  writeState({ tab })
}

export function readAgendaScope() {
  return readState().agendaScope
}

export function writeAgendaScope(agendaScope) {
  writeState({ agendaScope })
}

export function readMapPosition() {
  return readState().map
}

export function writeMapPosition(map) {
  writeState({ map })
}

export function isFilterActive(filter) {
  return filter.cats.length > 0 || filter.food
}

// 분류 칩은 OR(고른 것 중 하나면 보임, 아무것도 안 고르면 전부), 식사·간식은 분류와
// AND. 구간형 행사(F18)는 이 필터를 안 탄다 — zones 스위치로 따로 다룬다.
export function matchesFilter(event, filter) {
  if (isZoneEvent(event)) return true
  if (filter.cats.length > 0 && !filter.cats.includes(event.category)) return false
  if (filter.food && !hasFood(event)) return false
  return true
}
