// frontend/src/filterState.js
// F21(2026-10-25) — 분류 칩·내 관심 필터. 지도·일정이 같은 상태를 로컬에 저장해
// 쓴다(로그인 없음). 검색 결과에는 안 걸림(spec 명시).

import { isZoneEvent, hasFood } from './eventFormat'

const KEY = 'mapit:filter'

export function readFilter() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { cats: [], food: false, zones: true }
    const parsed = JSON.parse(raw)
    return {
      cats: Array.isArray(parsed.cats) ? parsed.cats : [],
      food: !!parsed.food,
      zones: parsed.zones !== false,
    }
  } catch {
    return { cats: [], food: false, zones: true }
  }
}

export function writeFilter(filter) {
  try {
    localStorage.setItem(KEY, JSON.stringify(filter))
  } catch {
    // 저장 막힌 환경(프라이빗 모드 등) — 이번 방문 동안만 메모리 상태로 동작
  }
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
