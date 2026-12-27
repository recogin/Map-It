// 공식 캠퍼스맵 호스트 페이지에 얹는 Map-It 행사 레이어 — 데이터 로직만(Task 3).
// DOM·kakao 참조는 여기 없음(mountMapitLayer는 Task 4에서 추가).
import { isTodayMapEvent, isZoneEvent } from '../src/eventFormat.js'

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
