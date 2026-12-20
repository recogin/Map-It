import { useEffect, useRef, useState } from 'react'
import { getMarkers, getSpecialPeriod } from '../api'
import MarkerDetailSheet from './MarkerDetailSheet'
import SearchPanel from './SearchPanel'
import FeedbackSheet from './FeedbackSheet'
import ReportView from './ReportView'
import PageHeader from './PageHeader'
import AgendaView from './AgendaView'
import TabBar from './TabBar'
import {
  LocationIcon,
  FeedbackIcon,
  AddIcon,
  RefreshIcon,
  SpinnerArcIcon,
  CircleAlertIcon,
  SearchXIcon,
  FoodIcon,
  CategoryIcon,
} from '../icons'
import {
  isLiveNow,
  isEventEnded,
  isEventToday,
  isTodayMapEvent,
  formatPinTag,
  formatLocation,
  isZoneEvent,
  hasFood,
  eventGroupKey,
  CATEGORY_PATHS,
} from '../eventFormat'
import {
  readFilter,
  writeFilter,
  isFilterActive,
  matchesFilter,
  readTab,
  writeTab,
  writeAgendaScope,
  readMapPosition,
  writeMapPosition,
} from '../filterState'
import FilterChips from './FilterChips'
import FilterSheet from './FilterSheet'
import { useOutsideClick } from '../useOutsideClick'

// "지금 진행 중"(LIVE) 재계산 주기 — 데이터가 분(HH:MM) 단위라 1분이면 충분하고,
// 45초 마커 폴링과 별개로 돈다(폴링 없이도 시간 경과만으로 LIVE 상태가 바뀌어야
// 하므로). docs 백엔드 제안(2026-09-16): 서버 계산 대신 클라이언트 시각 기준.
const LIVE_TICK_MS = 60000

const KAKAO_APP_KEY = import.meta.env.VITE_KAKAO_JS_KEY

// KAIST 캠퍼스 중심(카포전 대응으로 POSTECH로 바꿨다가 2026-09-22 복원).
const MAP_CENTER = { lat: 36.369, lng: 127.3615 }

// 앱 열자마자 위치 권한 자동 요청(2026-12-02 사용자 결정) — 허용되면 그 좌표를 지도
// 첫 화면 중심으로 쓴다. 거부·타임아웃·미지원이면 null을 돌려줘서 기존 체인
// (savedPosition ?? MAP_CENTER)을 그대로 쓴다. 사용자가 누른 동작이 아니라서
// handleLocateMe와 달리 에러 토스트는 안 띄운다.
function getInitialGeolocation() {
  if (!navigator.geolocation) return Promise.resolve(null)
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000 },
    )
  })
}

// 지도를 캠퍼스 밖으로 못 나가게 — Kakao Maps는 Google처럼 restriction 옵션이
// 없어서, 드래그가 끝날 때 중심 좌표가 bbox를 벗어나면 다시 안으로 당겨오는
// 방식으로 구현한다. 전체 뷰포트가 아니라 "중심점" 기준 — 줌아웃하면 캠퍼스
// 밖이 화면에 보이는 것 자체는 막을 수 없고(그럴 필요도 없음), 드래그로 아예
// 캠퍼스 밖으로 떠나버리는 것만 막는다.
//
// maps/kaist/buildings.json 전체 entrance 좌표 범위(lat 36.363968~36.377825,
// lon 127.355481~127.369689)에 여유를 두고 잡음(카포전 때 POSTECH bbox로
// 바꿨다가 2026-09-22 KAIST로 복원).
const CAMPUS_BOUNDS = { swLat: 36.36, swLng: 127.352, neLat: 36.381, neLng: 127.373 }

function clampCenterToCampus(kakao, map) {
  const center = map.getCenter()
  const lat = center.getLat()
  const lng = center.getLng()
  const clampedLat = Math.min(Math.max(lat, CAMPUS_BOUNDS.swLat), CAMPUS_BOUNDS.neLat)
  const clampedLng = Math.min(Math.max(lng, CAMPUS_BOUNDS.swLng), CAMPUS_BOUNDS.neLng)
  if (clampedLat !== lat || clampedLng !== lng) {
    map.panTo(new kakao.maps.LatLng(clampedLat, clampedLng))
    return true
  }
  return false
}

// StrictMode(개발 모드)는 effect를 마운트→언마운트→마운트로 두 번 실행하는데,
// <script> 태그를 그때마다 새로 추가하면 SDK가 중복 로드된다. 모듈 스코프에
// 로딩 Promise를 캐싱해서 여러 번 호출돼도 실제 로드는 한 번만 일어나게 한다.
let kakaoLoadPromise = null

function loadKakaoSdk(appKey) {
  if (window.kakao?.maps) return Promise.resolve(window.kakao)
  if (kakaoLoadPromise) return kakaoLoadPromise

  kakaoLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    // autoload=false + kakao.maps.load(): 스크립트가 로드되자마자 지도 관련
    // 서브모듈까지 자동으로 초기화하지 않고, 우리가 원하는 시점(map container가
    // DOM에 붙은 뒤)에 명시적으로 초기화하기 위한 Kakao SDK 표준 패턴.
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${appKey}&autoload=false`
    script.onload = () => window.kakao.maps.load(() => resolve(window.kakao))
    script.onerror = () => {
      kakaoLoadPromise = null
      reject(new Error('Kakao Maps SDK를 불러오지 못했습니다 (키 또는 네트워크를 확인하세요).'))
    }
    document.head.appendChild(script)
  })
  return kakaoLoadPromise
}

// 같은 건물에서 여러 행사가 열리면 마커가 겹쳐서 뒤엣것만 보인다. building_code가
// 있으면 그걸로 묶고(F26, 2026-11-09 확정 — 방·수동 입력 좌표가 몇 m씩 달라도 같은
// 건물이면 한 핀), 없는 행사는 예전처럼 좌표 소수점 5자리(~1m)로 묶는다. F24 흐림
// 처리(applyDimming의 selPosKey)도 같은 키를 써야 해서 여기 한 곳에 모아 둔다.
function locationKey(event) {
  return event.building_code ? `bc:${event.building_code}` : `${event.lat.toFixed(5)},${event.lng.toFixed(5)}`
}

function groupEventsByLocation(events) {
  const groups = new Map()
  for (const e of events) {
    if (e.lat == null || e.lng == null) continue
    const key = locationKey(e)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(e)
  }
  return [...groups.values()]
}

// 구간형 행사(F18, 공사·통제) — 같은 zone_id의 줄들을 zone_order 순서로 모은다.
// 점 하나짜리 구간(zone_order 매칭 오류 등)은 선을 그릴 수 없어 호출 쪽에서 거른다.
function groupEventsByZone(events) {
  const groups = new Map()
  for (const e of events) {
    if (!groups.has(e.zone_id)) groups.set(e.zone_id, [])
    groups.get(e.zone_id).push(e)
  }
  return [...groups.values()].map((zone) => [...zone].sort((a, b) => (a.zone_order ?? 0) - (b.zone_order ?? 0)))
}

// event_group_id로 묶인 행사(F23, 장소 여러 곳인 보통 행사 포함)는 몇 줄이든 하나로
// 센다. 묶을 키가 없는 행사는 평소대로 한 줄 = 한 건.
function countByGroup(events) {
  const seen = new Set()
  let count = 0
  for (const e of events) {
    const key = eventGroupKey(e)
    if (key == null || !seen.has(key)) count++
    if (key != null) seen.add(key)
  }
  return count
}

// 상세 시트 장소 줄 — "첫 점 → 끝 점"(F18 사용자 확정, 중간 점 수 상관없이 항상 둘만).
function zoneLocationLabel(zone) {
  const first = formatLocation(zone[0])
  const last = formatLocation(zone[zone.length - 1])
  return first === last ? first : `${first} → ${last}`
}


// "9.18–19" (같은 달) / "9.18–10.2"(다른 달) 식으로 짧게 — Event Date Chip용.
function formatChipRange(startStr, endStr) {
  const start = new Date(`${startStr}T00:00:00`)
  if (Number.isNaN(start.getTime())) return ''
  // "9/18"는 분수로 헷갈린다는 2026-10-18 동기 피드백(2026-10-27 반영) — 점으로.
  const startLabel = `${start.getMonth() + 1}.${start.getDate()}`
  if (!endStr || endStr === startStr) return startLabel
  const end = new Date(`${endStr}T00:00:00`)
  if (Number.isNaN(end.getTime())) return startLabel
  const sameMonth = start.getMonth() === end.getMonth()
  return `${startLabel}–${sameMonth ? end.getDate() : `${end.getMonth() + 1}.${end.getDate()}`}`
}

// 물방울 핀 모양 — Figma Marker Pin(12:14) 실제 경로("drop", 48×58.52 캔버스)를
// 폭 28px 기준으로 비례 축소(×0.8485)하고 둘레에 테두리 두께만큼 여백을 둔 값.
// 손으로 다시 그리지 않고 같은 곡선을 썼다. 색은 fill="var(--token)"로 둬서 특별
// 기간 마커색 덮어쓰기(§specialPeriod)가 SVG 안에서도 그대로 먹는다.
const PIN_PATH =
  'M15.5 1.5C7.8 1.5 1.5 7.8 1.5 15.5C1.5 25.3 15.5 38 15.5 38C15.5 38 29.5 25.3 29.5 15.5C29.5 7.8 23.2 1.5 15.5 1.5Z'
const PIN_VIEWBOX = '0 0 31 39.5'

// F21(2026-10-25) 식사·간식 그릇 — 핀 가운데 흰 점/날짜 꼬리표 자리에 바꿔 끼우는
// 원본 SVG 조각(Figma 379:1381, icons.jsx FoodIcon과 같은 경로). 칩·배지는 React
// 컴포넌트(FoodIcon)를 쓰지만, 핀은 el.innerHTML 문자열 조립이라 따로 둔다.
function foodGlyph(fill) {
  return (
    `<path d="M1 7H13C13 10.3 10.3 13 7 13C3.7 13 1 10.3 1 7Z" fill="${fill}" stroke="${fill}"/>` +
    `<path d="M4.5 5C3.5 4 5.5 3 4.5 1.5M7.5 5C6.5 4 8.5 3 7.5 1.5M10.5 5C9.5 4 11.5 3 10.5 1.5" ` +
    `stroke-width="1.2" stroke-linecap="round" stroke="${fill}"/>`
  )
}

// 분류별 핀 아이콘(F22, 2026-10-28, Figma 408:1526) — foodGlyph와 같은 경로.
// CATEGORY_PATHS에 없으면(공사/통제·null) null 반환, 호출하는 쪽에서 흰 점으로 대체.
function categoryGlyph(category, fill) {
  const paths = CATEGORY_PATHS[category]
  if (!paths) return null
  return (
    paths.fill.map((d) => `<path d="${d}" fill="${fill}"/>`).join('') +
    paths.stroke
      .map((d) => `<path d="${d}" fill="none" stroke="${fill}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`)
      .join('')
  )
}

// kind: 'today' | 'live' | 'ended'. ended는 0.76배로 작게(F7 사용자 결정).
// 가운데는 분류 아이콘(F22, 없으면 흰 점). food 배지는 끝난 핀 빼고 왼쪽 위
// 흰 배지로 따로 붙는다(사용자 확정 2026-10-28) — viewBox 밖으로 나가서
// overflow="visible" 필요.
function dropMarkup(kind, fillVar, category, food) {
  const scale = kind === 'ended' ? 0.76 : 1
  const w = (28 * scale).toFixed(1)
  const h = (36 * scale).toFixed(1)
  const catGlyph = categoryGlyph(category, 'var(--color-marker-active-ring)')
  const center = catGlyph
    ? `<svg x="8.5" y="8.5" width="14" height="14" viewBox="0 0 14 14">${catGlyph}</svg>`
    : `<circle class="map-pin-drop-dot" cx="15.5" cy="15.5" r="4.2" fill="var(--color-marker-active-ring)"/>`
  const foodBadge =
    food && kind !== 'ended'
      ? `<circle cx="4" cy="3" r="6.5" fill="#fff" stroke="var(--color-marker-active)" stroke-width="1.5"/>` +
        `<svg x="-0.5" y="-1.5" width="9" height="9" viewBox="0 0 14 14">${foodGlyph('var(--color-marker-active)')}</svg>`
      : ''
  return (
    `<svg class="map-pin-drop" viewBox="${PIN_VIEWBOX}" width="${w}" height="${h}" overflow="visible" aria-hidden="true">` +
    `<path d="${PIN_PATH}" fill="${fillVar}" stroke="var(--color-marker-active-ring)" stroke-width="2.5"/>` +
    `${center}${foodBadge}</svg>`
  )
}

// 내일 이후 — 흰 알약 + 날짜(M/D) + 아래 꼬리표 삼각형(Figma Later 315:60).
// 날짜 앞엔 분류 아이콘(F22, 초록), food는 알약 왼쪽 위에 걸치는 별도 배지.
function tagMarkup(event, category, food) {
  const label = formatPinTag(event)
  const catGlyph = categoryGlyph(category, 'var(--color-marker-active)')
  const catPrefix = catGlyph
    ? `<svg class="map-pin-tag-cat" width="11" height="11" viewBox="0 0 14 14" aria-hidden="true">${catGlyph}</svg>`
    : ''
  const foodBadge = food
    ? `<span class="map-pin-tag-food-badge" aria-hidden="true">` +
      `<svg width="9" height="9" viewBox="0 0 14 14">${foodGlyph('var(--color-marker-active)')}</svg></span>`
    : ''
  return (
    `<span class="map-pin-tag-pill t-badge">${catPrefix}${label}${foodBadge}</span>` +
    '<svg class="map-pin-tag-tip" viewBox="0 0 12 7" width="12" height="7" aria-hidden="true">' +
    '<path d="M0 0H12L6 7L0 0Z" fill="var(--color-marker-active)"/></svg>'
  )
}

// "남은 건수" 딱지(F16) — 대표 핀 오른쪽 위. later는 알약 폭이 글자마다 달라서
// 겹치지 않게 바깥(오른쪽)에 붙이고, 그 밖(물방울)은 핀 모서리에 걸치게 둔다.
function countBadgeMarkup(n, kind) {
  const mod = kind === 'later' ? ' map-pin-count-badge--later' : ''
  return `<span class="map-pin-count-badge${mod}">+${n}</span>`
}

// 행사 하나짜리 핀의 상태 — 먼저 맞는 것 하나(F7 사용자 결정, 2026-10-07):
// 1.끝남(서버 ended 또는 예정 종료 시각 경과) 2.지금 진행 중 3.오늘 4.내일 이후.
function pinKind(event, now) {
  if (isEventEnded(event, now)) return 'ended'
  if (isLiveNow(event, now)) return 'live'
  if (isEventToday(event, now)) return 'today'
  return 'later'
}

// 날짜+시간 정렬 키 — groupByDate(AgendaView.jsx)와 같은 형식.
const startKey = (e) => `${e.date_start}T${e.time_start || '99:99'}`
const endKey = (e) => `${e.date_end || e.date_start}T${e.time_end || '23:59'}`

// 여러 행사 핀(F16, 2026-10-17)의 대표 행사 — 검정 원 대신 대표 핀 + 남은 건수로
// 바꾸면서 "검정 바탕은 지도에서 없앤다"는 원칙에 맞춘 사용자 결정. 우선순위:
// 지금 진행 중 → 오늘 → 내일 이후 중 가장 이른 시작 → (전부 끝났으면) 가장 최근에
// 끝난 것. 대표의 pinKind가 곧 핀 모양·색이 돼서, 묶음도 행사 하나짜리와 같은
// 렌더링 경로를 탄다(검정 원 전용 코드가 더는 없음).
function pickRepresentative(group, now) {
  const live = group.find((e) => isLiveNow(e, now))
  if (live) return live
  const notEnded = group.filter((e) => !isEventEnded(e, now))
  if (notEnded.length > 0) {
    const today = notEnded.find((e) => isEventToday(e, now))
    if (today) return today
    return [...notEnded].sort((a, b) => (startKey(a) < startKey(b) ? -1 : 1))[0]
  }
  // 전부 끝남 — 가장 최근에 끝난 것(끝나는 시각이 가장 늦은 것).
  return [...group].sort((a, b) => (endKey(a) > endKey(b) ? -1 : 1))[0]
}

// 확대/축소할 때 핀 크기도 같이 바뀌게 — CustomOverlay는 화면 픽셀 고정이라
// 기본적으로는 줌 레벨과 무관하게 항상 같은 크기로 보인다. level=4(기본값)를
// 1.0배로 두고, 확대(level↓)하면 커지고 축소(level↑)하면 작아지되 너무
// 크거나 작아지지 않게 clamp. .map-container 에 CSS 변수(--pin-scale)로
// 꽂아두면 그 안의 모든 핀(.map-pin, .map-pin-me)에 상속돼서 개별 핀을
// 순회할 필요가 없다.
// 지도 건물 이름표 겹침(7주차 피드백) — 카카오맵 JS SDK엔 라벨 숨기기·크기 조절 공개
// API가 없어서 직접 줄일 방법이 없다. 대신 기본 확대를 한 단계 올려(레벨 숫자는
// 낮을수록 확대) 카카오가 자동으로 내려주는 라벨 밀도를 줄인다(2026-10-18, 사용자
// 결정 — 간접 완화, 보이는 범위는 조금 좁아짐). 핀 크기 기준점(pinScaleForLevel)도
// 같은 상수라 같이 따라간다.
const PIN_BASE_LEVEL = 3
function pinScaleForLevel(level) {
  const scale = 1 + (PIN_BASE_LEVEL - level) * 0.15
  return Math.min(1.4, Math.max(0.6, scale))
}

// 마커는 전부 CustomOverlay 핀으로 통일한다 — Kakao 기본 Marker는 이미지가 고정이라
// 색을 못 바꾸는데, 상태별 모양·색을 CSS/SVG로 제어하려면 통일이 필요하다(§3-1).
// F16(2026-10-17, 사용자 확정) — 여러 행사 핀의 검정 원 + 건수를 없애고, 대표 행사
// 하나의 핀(행사 하나짜리와 같은 모양·색) + "남은 건수" 흰 딱지로 바꿨다. 지도 위에서
// 진한 색은 핀(초록·빨강)에만 남기기 위함 — 그래서 묶음 전용 렌더링 경로가 더는 없다.
// posKey는 locationKey와 같은 식(건물 코드 또는 소수점 5자리) — F24 흐림 처리가
// "선택된 위치"를 찾을 때 이 키로 맞춰본다. 핀 위치는 대표 행사(pickRepresentative)
// 좌표를 쓴다 — 건물 묶음이면 group[0]의 좌표가 꼭 대표 행사 것은 아니라서.
function renderMarkerGroups(map, kakao, groups, onGroupClick, now) {
  return groups.map((group) => {
    const posKey = locationKey(group[0])
    const event = pickRepresentative(group, now)
    const position = new kakao.maps.LatLng(event.lat, event.lng)
    const kind = pinKind(event, now)
    const activeCount = group.filter((e) => !isEventEnded(e, now)).length
    const allEnded = activeCount === 0
    const extra = allEnded ? group.length - 1 : activeCount - 1

    const el = document.createElement('div')
    el.className = `map-pin map-pin--${kind}`
    el.title = event.title

    // food 배지는 대표 행사 혼자가 아니라 묶음 안 안 끝난 행사 중 하나라도
    // food면 뜬다(F22 사용자 확정) — 가운데 분류 아이콘은 대표 행사 기준 그대로.
    const food = group.some((e) => !isEventEnded(e, now) && hasFood(e))
    if (kind === 'later') {
      // 알약(글자 폭에 따라 너비가 바뀜)과 꼬리표를 한 덩어리(.map-pin-tag)로 묶어
      // 가운데 정렬한다 — 따로 두면 꼬리표가 알약 왼쪽 끝에 붙어버린다(실사용 확인).
      el.classList.add('map-pin-tag')
      el.innerHTML = tagMarkup(event, event.category, food)
    } else {
      const fillVar =
        kind === 'ended' ? 'var(--color-marker-ended)' : kind === 'live' ? 'var(--color-status-danger)' : 'var(--color-marker-active)'
      el.innerHTML = dropMarkup(kind, fillVar, event.category, food)
    }
    // N=0이면(안 끝난 행사 1건 + 끝난 행사들만 더 있는 경우) 딱지 없이 대표 핀만 —
    // 끝난 행사는 이미 지도·일정 탭 다른 곳에서 덜 두드러지게 보여주고 있어서다.
    if (extra > 0) el.innerHTML += countBadgeMarkup(extra, kind)

    el.addEventListener('click', () => onGroupClick(group))

    const overlay = new kakao.maps.CustomOverlay({
      map,
      position,
      content: el,
      xAnchor: 0.5,
      yAnchor: 1,
      zIndex: kind === 'ended' ? 4 : 5,
      clickable: true,
    })
    return { overlay, el, posKey }
  })
}

// 구간형 행사 첫 점 핀 — 물방울은 그대로, 가운데 흰 점 대신 "!"(Figma 359:576).
function zonePinMarkup(fillVar) {
  return (
    `<svg class="map-pin-drop" viewBox="${PIN_VIEWBOX}" width="28" height="36" aria-hidden="true">` +
    `<path d="${PIN_PATH}" fill="${fillVar}" stroke="var(--color-marker-active-ring)" stroke-width="2.5"/>` +
    `<text class="map-pin-zone-mark" x="15.5" y="21" text-anchor="middle">!</text>` +
    `</svg>`
  )
}

// 구간형 행사(F18, 공사·통제) — zone_order 순서로 점을 이은 선 두 겹(흰 10px 아래,
// 주황/회색 6px 위) + 첫 점 "!" 핀 + 끝 점 작은 원. 중간 점은 표시 없이 선의 꺾임만
// 담당(spec: "중간 점은 표시 없음"). 끝났으면 선·핀 전부 회색(regular 핀과 같은 ended
// 판정, 3일 그레이스는 /markers가 이미 걸러 보내므로 프론트는 신경 안 써도 됨).
// cleanup은 setMap(null)로 지우는 원래 평평한 목록, records는 F24 흐림 처리가
// zone_id로 찾아 opacity/strokeOpacity를 다시 매길 때 쓰는 묶음.
function renderZoneOverlays(map, kakao, zoneGroups, onZoneClick, now) {
  const cleanup = []
  const records = []
  zoneGroups.forEach((zone) => {
    if (zone.length < 2) return
    const first = zone[0]
    const ended = isEventEnded(first, now)
    const colorVar = ended ? 'var(--color-marker-ended)' : 'var(--color-zone)'
    // Kakao Polyline의 strokeColor는 리터럴 색 문자열로 — var(...)도 실제로는
    // 동작하지만(2026-10-18 실데이터로 확인, 처음엔 선이 안 보여서 이게 원인인 줄
    // 의심했으나 진짜 원인은 기본 지도 중심이 그 구간을 벗어나 있었던 것뿐이었음)
    // JS API 옵션에 CSS 변수를 넘기는 건 우연히 통하는 것이지 보장된 동작이
    // 아니라서 안전하게 리터럴로 고정. 토큰 값과 맞춰 둘 것(tokens.css).
    const strokeHex = ended ? '#9aa0a6' : '#e07b00'
    const path = zone.map((e) => new kakao.maps.LatLng(e.lat, e.lng))
    const handleClick = () => onZoneClick(zone)

    const lineWhite = new kakao.maps.Polyline({ map, path, strokeWeight: 10, strokeColor: '#ffffff', strokeOpacity: 1 })
    cleanup.push(lineWhite)
    const line = new kakao.maps.Polyline({ map, path, strokeWeight: 6, strokeColor: strokeHex, strokeOpacity: 1 })
    kakao.maps.event.addListener(line, 'click', handleClick)
    cleanup.push(line)

    const startEl = document.createElement('div')
    startEl.className = 'map-pin'
    startEl.title = first.title
    startEl.innerHTML = zonePinMarkup(colorVar)
    startEl.addEventListener('click', handleClick)
    cleanup.push(
      new kakao.maps.CustomOverlay({
        map,
        position: path[0],
        content: startEl,
        xAnchor: 0.5,
        yAnchor: 1,
        zIndex: ended ? 4 : 5,
        clickable: true,
      }),
    )

    const endEl = document.createElement('div')
    endEl.className = `map-pin-zone-end${ended ? ' map-pin-zone-end--ended' : ''}`
    cleanup.push(
      new kakao.maps.CustomOverlay({
        map,
        position: path[path.length - 1],
        content: endEl,
        xAnchor: 0.5,
        yAnchor: 0.5,
        zIndex: ended ? 4 : 5,
        clickable: false,
      }),
    )
    records.push({ zoneId: first.zone_id, lineWhite, line, startEl, endEl })
  })
  return { cleanup, records }
}

function createMeOverlay(kakao, map, position) {
  const el = document.createElement('div')
  el.className = 'map-pin-me'
  const halo = document.createElement('span')
  halo.className = 'map-pin-me-halo'
  const dot = document.createElement('span')
  dot.className = 'map-pin-me-dot'
  el.appendChild(halo)
  el.appendChild(dot)
  return new kakao.maps.CustomOverlay({
    map,
    position,
    content: el,
    xAnchor: 0.5,
    yAnchor: 0.5,
    zIndex: 3,
    clickable: false,
  })
}

// 첫 방문 안내를 이미 닫았는지 — 기기에 저장한다. 저장을 못 읽는 환경(프라이빗 모드 등)
// 에서는 매번 뜨는 대신 아예 띄우지 않는다(들어올 때마다 막아서는 것보다 낫다).
const INTRO_SEEN_KEY = 'mapit:intro-seen'
function readIntroSeen() {
  try {
    return localStorage.getItem(INTRO_SEEN_KEY) === '1'
  } catch {
    return true
  }
}

// 핀 안내 팝업 — Figma Screens "지도 — 핀 안내 열림(확정안)"(316:1075). "?" 버튼 바로
// 아래 뜨고, 다섯 줄은 전부 고정 문구라 별도 상태 없이 정적으로 그린다.
function GuideDrop({ fillVar, width, height }) {
  return (
    <svg viewBox={PIN_VIEWBOX} width={width} height={height} aria-hidden="true">
      <path d={PIN_PATH} fill={fillVar} stroke="var(--color-marker-active-ring)" strokeWidth="2.5" />
      <circle cx="15.5" cy="15.5" r="4.2" fill="var(--color-marker-active-ring)" />
    </svg>
  )
}

function PinGuidePopup({ onClose }) {
  return (
    <div className="map-guide-popup" role="dialog" aria-label="핀 안내">
      <div className="map-guide-popup-head">
        <span className="t-body-med">핀 안내</span>
        <button type="button" className="map-guide-popup-close" onClick={onClose} aria-label="닫기">
          ✕
        </button>
      </div>
      <div className="map-guide-popup-row">
        <span className="map-guide-popup-icon">
          <GuideDrop fillVar="var(--color-status-danger)" width={27} height={35} />
        </span>
        <span className="t-body-sm">지금 진행 중</span>
      </div>
      <div className="map-guide-popup-row">
        <span className="map-guide-popup-icon">
          <GuideDrop fillVar="var(--color-marker-active)" width={28} height={36} />
        </span>
        <span className="t-body-sm">오늘 열리는 행사</span>
      </div>
      {/* F26(2026-11-09) — 지도는 오늘 행사만이라 꼬리표 핀 모양 안내는 더 이상
          안 맞음. 문구만 남김. */}
      <div className="map-guide-popup-row">
        <span className="t-body-sm">내일 이후 행사는 일정 탭에서</span>
      </div>
      <div className="map-guide-popup-row">
        <span className="map-guide-popup-icon">
          <GuideDrop fillVar="var(--color-marker-ended)" width={21} height={27} />
        </span>
        <span className="map-guide-popup-text">
          <span className="t-body-sm">끝난 행사</span>
          <span className="t-caption">끝난 뒤 3일 동안 남아 있음</span>
        </span>
      </div>
      <div className="map-guide-popup-row">
        <span className="map-guide-popup-icon map-guide-popup-icon--group" aria-hidden="true">
          <GuideDrop fillVar="var(--color-marker-active)" width={27} height={34} />
          <span className="map-pin-count-badge map-pin-count-badge--mini">+2</span>
        </span>
        <span className="map-guide-popup-text">
          <span className="t-body-sm">같은 곳에 여러 행사</span>
          <span className="t-caption">가장 급한 행사 핀 + 남은 건수</span>
        </span>
      </div>
      <div className="map-guide-popup-row">
        <span className="map-guide-popup-icon" aria-hidden="true">
          <svg width="28" height="28" viewBox="0 0 28 28">
            <path d="M5 22L14 10L23 6" stroke="var(--color-zone)" strokeWidth="3" strokeLinecap="round" fill="none" />
          </svg>
        </span>
        <span className="t-body-sm">공사·통제 구간 — 누르면 기간과 내용</span>
      </div>
      <div className="map-guide-popup-row map-guide-legend-head">
        <span className="t-body-sm">가운데 그림</span>
      </div>
      <div className="map-guide-legend-grid">
        {Object.keys(CATEGORY_PATHS).map((cat) => (
          <span key={cat} className="map-guide-legend-item">
            <span className="map-guide-legend-icon">
              <CategoryIcon category={cat} fill="var(--color-marker-active-ring)" />
            </span>
            <span className="t-caption">{cat}</span>
          </span>
        ))}
        <span className="map-guide-legend-item">
          <span className="map-guide-legend-icon map-guide-legend-icon--food">
            <FoodIcon fill="var(--color-marker-active)" />
          </span>
          <span className="t-caption">식사·간식</span>
        </span>
        <span className="map-guide-legend-item">
          <span className="map-guide-legend-icon">
            <span className="map-guide-legend-dot" />
          </span>
          <span className="t-caption">분류 없음</span>
        </span>
      </div>
      <div className="map-guide-popup-row">
        <span className="t-caption">식사·간식은 핀 왼쪽 위 흰 배지</span>
      </div>
    </div>
  )
}

export default function MapView({ onAddClick }) {
  const mapContainerRef = useRef(null)
  const mapObjRef = useRef(null)
  const markerInstancesRef = useRef([])
  const zoneInstancesRef = useRef([]) // 구간형 행사(F18) 선+점 — Polyline/CustomOverlay 섞여 있음, 전부 setMap(null)로 지움
  const zoneRecordsRef = useRef([]) // F24 흐림 처리용 — zone_id별 선·핀 묶음(cleanup과 별도)
  const meOverlayRef = useRef(null)
  const toastTimerRef = useRef(null)
  const allEventsRef = useRef([]) // 마지막으로 받아온 전체 목록 — 필터 바뀔 때 재조회 없이 재사용
  const boundaryToastAtRef = useRef(0) // 캠퍼스 이탈 토스트 스팸 방지용 타임스탬프
  const agendaPanelRef = useRef(null)

  const [status, setStatus] = useState('loading') // loading | ready | error | no-key
  const [errorMessage, setErrorMessage] = useState('')
  const [markerCount, setMarkerCount] = useState(0)
  // "행사 N건 표시 중" 배지용 — markerCount(좌표 있는 전체, 끝난 핀 포함)와 달리
  // 끝나지 않은 행사만 센다(F7). F26부터는 지도 범위가 오늘뿐이라 자연히 "오늘 N건".
  const [activeMarkerCount, setActiveMarkerCount] = useState(0)
  // F26(2026-11-09) — 칩 필터와 무관한 "오늘 남은 행사" 수(빈 상태 카드 판단용)와
  // "내일부터 N건"(두 번째 알약 칸·빈 상태 카드 안내문).
  const [todayEventsLeft, setTodayEventsLeft] = useState(0)
  const [laterCount, setLaterCount] = useState(0)
  // 필터 창 분류별 건수(F21) — { "학술": n, ..., null: n }, 항상 전체 기준.
  const [categoryCounts, setCategoryCounts] = useState({})
  // food 칸이 응답에 있는지(B13 배포 전엔 전부 undefined) — 있을 때만 식사·간식 칩·아이콘을 보여준다.
  const [foodFieldExists, setFoodFieldExists] = useState(false)
  // 한 번에 하나의 위치를 연다. 그 위치에 행사가 1건이면 배열 길이 1, 겹쳐 있으면 N.
  const [selectedGroup, setSelectedGroup] = useState(null)
  // 겹침 목록(group.length>1)에서 고른 행사 번호 — F24 흐림 처리가 "이 자리 중 어느
  // 핀이 또렷해야 하는지"를 알아야 해서 MarkerDetailSheet 내부 상태를 끌어올림.
  // null이면 아직 목록 화면(group.length===1일 땐 안 씀).
  const [selectedIndex, setSelectedIndex] = useState(null)
  const [markersLoading, setMarkersLoading] = useState(true)
  const [markersFetchFailed, setMarkersFetchFailed] = useState(false)
  const [me, setMe] = useState(null) // { lat, lng } | null — 내 위치, one-shot
  const [locating, setLocating] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  // 지도/일정/제보 전환 — 모바일은 하단 탭바로 전체화면 전환, PC는 지도 위 플로팅
  // 패널(일정)·FAB+모달(제보)로 표현만 다르고 상태는 하나(2026-09-16 합의 구조를
  // 2026-10-01 하단 탭바 추가로 'report' 확장 — Figma Mobile Apps Prototyping Kit
  // Tab bar 패턴 반영, 카포전 검증 "하단이 비어 쏠려 보인다" 피드백 해결).
  // 직전 탭 기억(F25 part3, 2026-11-01 확정) — 열려 있던 상세·검색어는 기억 안 함, 탭만.
  const [activeView, setActiveView] = useState(readTab) // 'map' | 'agenda' | 'report'
  const [reportKind, setReportKind] = useState(null) // null(종류 선택) | 'event' | 'issue'
  const [introSeen, setIntroSeen] = useState(readIntroSeen)
  // "지금 진행 중"(LIVE) 재계산용 시계 — 1분마다 갱신되면 핀/시트/아젠다가 같이 갱신된다.
  const [now, setNow] = useState(() => new Date())
  // 45초 폴링의 stale closure가 마운트 시점의 now(과거 시각)로 LIVE 판정을
  // 되돌려버리지 않도록 ref로도 최신값을 들고 있는다.
  const nowRef = useRef(now)
  nowRef.current = now
  // F24 흐림 처리 — renderPins(명령형, state 아님)에서도 최신 선택을 읽어야 해서 ref.
  const selectedGroupRef = useRef(null)
  selectedGroupRef.current = selectedGroup
  const selectedIndexRef = useRef(null)
  selectedIndexRef.current = selectedIndex
  // 겹침 목록에서 고른 행사의 "제 핀"(선택됨 크기, 맨 위) — 그 자리의 대표 핀은
  // applyDimming이 흐리게 두고, 이 오버레이가 그 위에 또렷하게 뜬다(Figma 419:2724).
  const chosenOverlayRef = useRef(null)
  const [allEvents, setAllEvents] = useState([]) // 아젠다 뷰용(지도 핀은 ref+명령형 렌더 유지)
  // 제보 완료/실패, 마커 로드 실패를 전부 이 토스트 하나로 처리한다.
  // { type: 'success' | 'error', message, actionLabel?, onAction? }
  const [toast, setToast] = useState(null)
  // "특별 기간" 배너/마커색 — 평소엔 null(=비활성), admin이 설정한 기간에만
  // {active:true, name, start_date, end_date, marker_color}(2026-10-02).
  const [specialPeriod, setSpecialPeriod] = useState(null)
  // 검색 결과가 0건일 때의 검색어(SearchPanel이 알려줌) — 안내 카드와 배지에 쓴다.
  const [noResultQuery, setNoResultQuery] = useState(null)
  // "검색 지우기" — key를 바꿔 SearchPanel을 새로 마운트하면 입력이 비워진다.
  const [searchKey, setSearchKey] = useState(0)
  // 돋보기를 누르면 1줄이 검색창으로 바뀐다(F26, 2026-11-09 확정) — 칩 줄·상태
  // 알약은 그동안 숨김.
  const [searchOpen, setSearchOpen] = useState(false)
  // 핀 안내 팝업(F7, "?" 버튼) — 처음에는 닫힘.
  const [guideOpen, setGuideOpen] = useState(false)
  const guideRef = useRef(null)
  // 분류 칩·내 관심 필터(F21, 2026-10-25) — 지도·일정이 같은 상태를 로컬에 저장해 쓴다.
  const [filter, setFilter] = useState(readFilter)
  // 45초 폴링(§2-4)이 마운트 시점 closure로 renderPins를 부르면 그때의 filter로
  // 되돌아가 버린다(2026-11-04, 사용자 제보 — 필터가 "시간 지나면 풀림"). now처럼
  // ref로도 최신값을 들고 있는다.
  const filterRef = useRef(filter)
  filterRef.current = filter
  const [filterSheetOpen, setFilterSheetOpen] = useState(false)
  // 지도를 끌거나 확대/축소하는 동안 칩 줄·상단 딱지·"?"를 숨긴다(F21 S7, drag-hide).
  const [chipsHidden, setChipsHidden] = useState(false)
  const chipsHideTimerRef = useRef(null)

  function toggleCat(key) {
    setFilter((f) => ({ ...f, cats: f.cats.includes(key) ? f.cats.filter((c) => c !== key) : [...f.cats, key] }))
  }
  function toggleFood() {
    setFilter((f) => ({ ...f, food: !f.food }))
  }
  function toggleZones(zones) {
    setFilter((f) => ({ ...f, zones }))
  }
  function resetFilter() {
    setFilter({ cats: [], food: false, zones: true })
  }

  // 초기화 칩(F25 part4, 2026-11-01 확정) — 분류·식사·간식만 풀고(zones·탭·일정
  // 범위·지도 위치는 그대로), 3초 "되돌리기"로 직전 값을 복원.
  function resetFilterWithUndo() {
    const prev = filter
    resetFilter()
    showToast('success', '보기 설정을 모두 풀었어요.', {
      actionLabel: '되돌리기',
      onAction: () => setFilter(prev),
      durationMs: 3000,
    })
  }

  useEffect(() => {
    writeFilter(filter)
  }, [filter])

  useEffect(() => {
    writeTab(activeView)
  }, [activeView])

  // 구간형 행사(F18) 선·첫 점 핀을 눌렀을 때 — 상세 시트엔 zone_order 1(첫 줄)
  // 기준으로 보여주되, 장소만 "첫 점 → 끝 점"으로 바꿔 끼운다. group 길이가 1이면
  // MarkerDetailSheet가 곧바로 SheetDetail을 띄우므로 겹침 목록 분기를 안 탄다.
  function selectZone(zone) {
    setGuideOpen(false)
    setSelectedIndex(null)
    setSelectedGroup([{ ...zone[0], location_raw: zoneLocationLabel(zone), building_name: null, room: null }])
  }

  // 핀을 눌러 상세를 열 때는 안내 팝업을 닫는다(F7 닫힘 조건). 새로 고른 위치는
  // 항상 목록 화면부터(겹침이면) — 이전 위치에서 고른 번호가 새 위치에 남으면 안 됨.
  function selectGroup(group) {
    setGuideOpen(false)
    setSelectedIndex(null)
    setSelectedGroup(group)
  }

  // 상세 열면 고른 핀만 또렷, 나머지는 흐리게(F24, 2026-11-01 확정). renderPins가
  // 핀을 다시 그릴 때마다, 그리고 selectedGroup이 바뀔 때마다(핀을 새로 그리지
  // 않고도) 호출한다 — 핀 1건이 아니라 여러 행사 묶음이면 "겹침 목록"이 아직 떠
  // 있는 상태라 보고, 그 위치 전체를 하나의 단위로 또렷하게 둔다(목록이 떠 있는
  // 동안은 흐리지 않는다는 spec과 같은 결과: 겹침 목록 화면 자체가 이미 상세
  // 시트라, 지도는 "그 위치"만 또렷하면 충분하다).
  function applyDimming() {
    const group = selectedGroupRef.current
    const idx = selectedIndexRef.current
    const open = !!group && group.length > 0
    const first = group?.[0]
    const selPosKey = open && first?.zone_id == null && first?.lat != null ? locationKey(first) : null
    const selZoneId = open && first?.zone_id != null ? first.zone_id : null
    // 겹침 목록(group.length>1)에서 번호를 골랐을 때만 "그 행사"가 따로 또렷해지고
    // 대표 핀(+N 딱지 포함)은 뒤에서 흐려진다(Figma 419:2724). 목록이 아직 떠 있으면
    // (idx==null) 그 자리 전체를 하나의 단위로 또렷하게 둔다 — 지금과 같음.
    const chosen = open && group.length > 1 && idx != null ? group[idx] : null

    markerInstancesRef.current.forEach(({ el, posKey }) => {
      const atSelected = open && posKey === selPosKey
      const selected = atSelected && !chosen
      el.classList.toggle('map-pin--dimmed', open && (!atSelected || !!chosen))
      el.classList.toggle('map-pin--selected', selected)
    })
    zoneRecordsRef.current.forEach(({ zoneId, lineWhite, line, startEl, endEl }) => {
      const selected = open && zoneId === selZoneId
      const dimmed = open && !selected
      startEl.classList.toggle('map-pin--dimmed', dimmed)
      startEl.classList.toggle('map-pin--selected', selected)
      endEl.classList.toggle('map-pin--dimmed', dimmed)
      line.setOptions({ strokeOpacity: dimmed ? 0.35 : 1 })
      lineWhite.setOptions({ strokeOpacity: dimmed ? 0.35 : 1 })
    })

    // 고른 행사만의 "제 핀" — 대표 핀 자리 위, 선택됨 크기로 따로 띄운다.
    const kakao = window.kakao
    const map = mapObjRef.current
    if (chosen && kakao && map && chosen.lat != null && chosen.lng != null) {
      const kind = pinKind(chosen, nowRef.current)
      const el = chosenOverlayRef.current?.el ?? document.createElement('div')
      el.className = `map-pin map-pin--${kind} map-pin--selected`
      const food = hasFood(chosen)
      if (kind === 'later') {
        el.classList.add('map-pin-tag')
        el.innerHTML = tagMarkup(chosen, chosen.category, food)
      } else {
        const fillVar =
          kind === 'ended' ? 'var(--color-marker-ended)' : kind === 'live' ? 'var(--color-status-danger)' : 'var(--color-marker-active)'
        el.innerHTML = dropMarkup(kind, fillVar, chosen.category, food)
      }
      const position = new kakao.maps.LatLng(chosen.lat, chosen.lng)
      if (chosenOverlayRef.current) {
        chosenOverlayRef.current.overlay.setPosition(position)
        chosenOverlayRef.current.overlay.setMap(map)
      } else {
        chosenOverlayRef.current = {
          el,
          overlay: new kakao.maps.CustomOverlay({
            map,
            position,
            content: el,
            xAnchor: 0.5,
            yAnchor: 1,
            zIndex: 50,
            clickable: false,
          }),
        }
      }
    } else if (chosenOverlayRef.current) {
      chosenOverlayRef.current.overlay.setMap(null)
    }
  }

  // 핀을 새로 그리지 않는 선택 변경(핀 클릭·겹침 목록에서 고르기·검색 결과 선택·
  // 닫기)에도 바로 반영.
  useEffect(() => {
    applyDimming()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGroup, selectedIndex])

  // 안내 팝업 바깥 클릭·Esc로 닫기 — 모바일도 열리므로 PC 전용인 useOutsideClick은
  // 안 쓰고 여기서 직접 감지한다.
  useEffect(() => {
    if (!guideOpen) return undefined
    function onPointerDown(e) {
      if (guideRef.current && !guideRef.current.contains(e.target)) setGuideOpen(false)
    }
    function onKey(e) {
      if (e.key === 'Escape') setGuideOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [guideOpen])

  useEffect(() => {
    getSpecialPeriod().then((res) => {
      if (res?.active) setSpecialPeriod(res)
    })
  }, [])

  // 마커 색은 CSS 변수 하나만 덮어쓰면 .map-pin--active 전체에 상속된다(개별 핀
  // 순회 불필요 — --pin-scale과 같은 패턴).
  useEffect(() => {
    if (specialPeriod?.marker_color) {
      mapContainerRef.current?.style.setProperty('--color-marker-active', specialPeriod.marker_color)
    }
  }, [specialPeriod])

  function showToast(type, message, opts = {}) {
    clearTimeout(toastTimerRef.current)
    setToast({ type, message, ...opts })
    // 액션 버튼이 있는 토스트는 기본적으로 사용자가 누르거나 다음 토스트가 뜰 때까지
    // 유지한다 — durationMs를 명시한 경우만(F25 초기화 칩 되돌리기, 3초) 그래도 닫는다.
    const duration = opts.durationMs ?? (opts.actionLabel ? null : 2600)
    if (duration) {
      toastTimerRef.current = setTimeout(() => setToast(null), duration)
    }
  }

  function dismissToast() {
    clearTimeout(toastTimerRef.current)
    setToast(null)
  }

  // 캐시된 events로 다시 그린다 — 네트워크 요청 없음.
  function renderPins(map, kakao, events) {
    markerInstancesRef.current.forEach((r) => r.overlay.setMap(null))
    zoneInstancesRef.current.forEach((m) => m.setMap(null))
    const withCoords = events.filter((e) => e.lat != null && e.lng != null)
    // 구간형 행사(F18)는 핀이 아니라 선으로 그리고, "여러 행사 핀"(F16) 묶음에도
    // 안 들어간다 — 완전히 다른 렌더링 경로를 타서 자연히 섞이지 않는다.
    const allPointEvents = withCoords.filter((e) => !isZoneEvent(e))
    const allZoneGroups = groupEventsByZone(withCoords.filter(isZoneEvent))
    // 지도는 오늘 행사만(F26, 2026-11-09 확정) — 내일 이후(꼬리표)는 빼고, 끝난
    // 행사는 "오늘 끝난 것"만 남긴다(3일 유지는 일정 탭 전용). 검색·일정 탭에서
    // 내일 이후 행사를 골라 상세를 보는 동안에는 그 행사만 예외로 끼워 넣는다
    // (상세 닫으면 selectedGroup이 null이 되면서 자동으로 다시 빠짐).
    const selected = selectedGroupRef.current
    const selectedPointIds = new Set(
      selected && selected[0]?.zone_id == null ? selected.map((e) => e.id).filter((id) => id != null) : [],
    )
    const todayPointEvents = allPointEvents.filter(
      (e) => isTodayMapEvent(e, nowRef.current) || selectedPointIds.has(e.id),
    )
    // food 칸이 응답에 있는지 이번 데이터로 바로 판단(F25 part2) — foodFieldExists
    // state는 한 렌더 뒤처져서, 복원된 food 필터가 응답 오기 전까지 행사를 다 가리는
    // 버그가 있었다. 이번 pass의 필터링에는 state 대신 이 지역 값을 쓴다.
    const foodKnown = todayPointEvents.some((e) => e.food !== undefined)
    const currentFilter = filterRef.current
    const effectiveFilter = currentFilter.food && !foodKnown ? { ...currentFilter, food: false } : currentFilter
    // 분류 칩·내 관심 필터(F21) — 구간은 분류 필터를 안 타고 zones 스위치로만 켜고 끈다.
    const pointEvents = todayPointEvents.filter((e) => matchesFilter(e, effectiveFilter))
    const zoneGroups = currentFilter.zones ? allZoneGroups : []

    const groups = groupEventsByLocation(pointEvents)
    markerInstancesRef.current = renderMarkerGroups(map, kakao, groups, selectGroup, nowRef.current)
    const zoneResult = renderZoneOverlays(map, kakao, zoneGroups, selectZone, nowRef.current)
    zoneInstancesRef.current = zoneResult.cleanup
    zoneRecordsRef.current = zoneResult.records
    applyDimming()

    // 구간은 점 수와 무관하게 zone_id 하나당 하나로 세고(F18), 끊어진 구간끼리
    // event_group_id를 공유하면 그마저 하나로 더 묶는다(F23). 점 마커도 같은 키를
    // 공유하면(장소 여러 곳인 보통 행사, 예: 학과 설명회) 하나로 센다.
    const zoneEventCount = new Set(zoneGroups.map((zone) => eventGroupKey(zone[0]))).size
    setMarkerCount(countByGroup(pointEvents) + zoneEventCount)
    // "N건"의 N은 끝나지 않은 행사 수(F7) — 핀은 끝난 지 3일 이내까지
    // 계속 보이지만 배지 숫자에는 안 넣는다. 대표는 zone_order 1(첫 줄).
    const activePoints = countByGroup(pointEvents.filter((e) => !isEventEnded(e, nowRef.current)))
    const activeZoneCount = new Set(
      zoneGroups.filter((zone) => !isEventEnded(zone[0], nowRef.current)).map((zone) => eventGroupKey(zone[0])),
    ).size
    setActiveMarkerCount(activePoints + activeZoneCount)

    // "오늘 남은 행사가 없어요" 빈 상태(F26) — 칩 필터와 무관하게 "진짜 0건"일 때만
    // 띄운다. 필터 때문에 0건으로 보이는 건 기존 "지금 표시할 행사가 없어요" 카드 몫.
    setTodayEventsLeft(countByGroup(todayPointEvents.filter((e) => !isEventEnded(e, nowRef.current))))
    // "내일부터 N건"(F26) — pinKind가 'later'인(안 끝났고 오늘도 아닌) 행사 수.
    setLaterCount(countByGroup(allPointEvents.filter((e) => pinKind(e, nowRef.current) === 'later')))

    // 필터 창 분류 건수(F21) — 필터와 무관하게 오늘 기준(F26)으로 몇 건 "더" 있는지.
    const counts = { null: 0 }
    for (const e of todayPointEvents) {
      if (isEventEnded(e, nowRef.current)) continue
      const key = e.category ?? 'null'
      counts[key] = (counts[key] || 0) + 1
    }
    setCategoryCounts(counts)
    setFoodFieldExists(foodKnown)
  }

  // silent=true면 로딩/에러 UI 없이 조용히 재조회(제보 성공 후 핀 색 갱신용).
  function fetchAndRenderMarkers(map, kakao, { silent = false } = {}) {
    if (!silent) setMarkersLoading(true)
    getMarkers()
      .then((events) => {
        allEventsRef.current = events
        setAllEvents(events) // 아젠다 뷰는 일반 React 렌더라 ref 대신 state로도 들고 있는다
        renderPins(map, kakao, events)
        setMarkersFetchFailed(false)
        if (!silent) dismissToast()
      })
      .catch(() => {
        // 처음부터 못 불러온 경우는 지도 가운데 안내 카드(다시 시도)로 알린다 —
        // Figma "지도 통신 오류"(226:12695). 조용한 재조회 실패는 화면을 건드리지 않는다.
        setMarkersFetchFailed(true)
      })
      .finally(() => {
        if (!silent) setMarkersLoading(false)
      })
  }

  useEffect(() => {
    if (!KAKAO_APP_KEY) {
      setStatus('no-key')
      return
    }

    let cancelled = false
    let resizeObserver = null

    loadKakaoSdk(KAKAO_APP_KEY)
      .then(async (kakao) => {
        if (cancelled || !mapContainerRef.current) return
        // 지도 위치·확대 기억(F25 part3) — 12시간 안에 다시 연 경우만, 공유 링크·검색·
        // "내 위치"처럼 더 우선인 시작 위치가 없을 때의 기본값으로만 끼워 넣는다.
        const savedPosition = readMapPosition()
        // 앱 열자마자 위치 권한 자동 요청(2026-12-02) — 허용되면 이 좌표가 최우선.
        const geoPosition = await getInitialGeolocation()
        if (cancelled || !mapContainerRef.current) return
        const initialCenter = geoPosition ?? savedPosition ?? MAP_CENTER
        const map = new kakao.maps.Map(mapContainerRef.current, {
          center: new kakao.maps.LatLng(initialCenter.lat, initialCenter.lng),
          level: savedPosition?.level ?? PIN_BASE_LEVEL,
        })
        mapObjRef.current = map
        setStatus('ready')
        fetchAndRenderMarkers(map, kakao)

        const applyPinScale = () => {
          mapContainerRef.current?.style.setProperty('--pin-scale', pinScaleForLevel(map.getLevel()))
        }
        applyPinScale()
        kakao.maps.event.addListener(map, 'zoom_changed', applyPinScale)

        // 탭바가 나타나거나 화면이 회전·리사이즈되면 지도 컨테이너 크기가 바뀐다.
        // Kakao 지도는 컨테이너 크기 변화를 스스로 알지 못해서 relayout()으로
        // 알려줘야 타일이 어긋나지 않는다 — 보던 중심 좌표는 그대로 유지.
        resizeObserver = new ResizeObserver(() => {
          const center = map.getCenter()
          map.relayout()
          map.setCenter(center)
        })
        resizeObserver.observe(mapContainerRef.current)

        kakao.maps.event.addListener(map, 'dragend', () => {
          if (clampCenterToCampus(kakao, map)) {
            const now = Date.now()
            if (now - boundaryToastAtRef.current > 4000) {
              boundaryToastAtRef.current = now
              showToast('error', '캠퍼스 밖으로는 이동할 수 없어요.')
            }
          }
        })

        // 지도를 끌거나 확대/축소하는 동안 칩 줄·상단 딱지를 숨긴다(F21 S7) — dragstart·
        // zoom_start는 사용자 조작에서만 뜨고 panTo 같은 코드 이동에서는 안 뜬다(Kakao
        // Maps SDK 동작), 그래서 "핀 눌러 상세 열기"는 따로 안 막아도 된다. idle 뒤
        // 0.4초 지나면 다시 보이되, 그 사이 또 움직이면 타이머를 취소한다(debounce).
        const hideChips = () => {
          clearTimeout(chipsHideTimerRef.current)
          setChipsHidden(true)
        }
        const scheduleShowChips = () => {
          clearTimeout(chipsHideTimerRef.current)
          chipsHideTimerRef.current = setTimeout(() => setChipsHidden(false), 400)
        }
        kakao.maps.event.addListener(map, 'dragstart', hideChips)
        kakao.maps.event.addListener(map, 'zoom_start', hideChips)
        kakao.maps.event.addListener(map, 'idle', scheduleShowChips)

        // 멈출 때마다 저장(F25 part3) — 공유 링크로 들어온 뒤처럼 더 우선인 시작 위치는
        // 이 저장값을 덮어쓸 뿐 충돌은 없다(다음 방문의 기본값일 뿐이라서).
        kakao.maps.event.addListener(map, 'idle', () => {
          const center = map.getCenter()
          writeMapPosition({ lat: center.getLat(), lng: center.getLng(), level: map.getLevel(), savedAt: Date.now() })
        })
      })
      .catch((err) => {
        if (cancelled) return
        setErrorMessage(err.message)
        setStatus('error')
      })

    return () => {
      cancelled = true
      resizeObserver?.disconnect()
      clearTimeout(chipsHideTimerRef.current)
    }
  }, [])

  // 1분 시계가 틱할 때(LIVE 판정 갱신) 핀을 다시 그린다.
  useEffect(() => {
    if (mapObjRef.current && window.kakao) {
      renderPins(mapObjRef.current, window.kakao, allEventsRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now])

  // 분류 칩·필터가 바뀌면(F21) 재조회 없이 캐시된 목록으로 다시 그린다.
  useEffect(() => {
    if (mapObjRef.current && window.kakao) {
      renderPins(mapObjRef.current, window.kakao, allEventsRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter])

  // 검색·일정 탭에서 오늘이 아닌 행사를 선택하면(renderPins의 selectedPointIds
  // 예외) 그 핀도 바로 보여야 하는데, 기존엔 [now] 1분 시계나 [filter] 변경이
  // 있어야만 renderPins가 다시 돌아서 선택 직후 최대 1분간 핀이 안 뜨는 버그가
  // 있었다(2026-12-20, 사용자 제보 — 일정 탭에서 미래 행사 상세를 눌렀는데 지도
  // 핀이 안 보임). 선택이 바뀌는 즉시 다시 그린다.
  useEffect(() => {
    if (mapObjRef.current && window.kakao) {
      renderPins(mapObjRef.current, window.kakao, allEventsRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGroup])

  // "지금 진행 중"(LIVE) 갱신용 1분 시계. 탭이 안 보일 땐 굳이 돌릴 필요 없다(§2-4의
  // 45초 폴링과 같은 절약 이유).
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') setNow(new Date())
    }
    const intervalId = setInterval(tick, LIVE_TICK_MS)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(intervalId)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])

  // PC는 일정 패널이 배경 딤 없이 지도 위에 떠서(계속 조작 가능하게) 바깥 클릭으로
  // 안 닫혔다 — 별도로 감지(§useOutsideClick, 2026-09-16 사용자 버그 리포트).
  useOutsideClick(agendaPanelRef, () => setActiveView('map'), activeView === 'agenda')

  function handleSearchSelect(event) {
    selectGroup([event])
    setSearchOpen(false)
    if (mapObjRef.current && event.lat != null && event.lng != null) {
      mapObjRef.current.panTo(new window.kakao.maps.LatLng(event.lat, event.lng))
    }
  }

  // "내일부터 N건 ›" · 빈 상태 카드 버튼(F26, 2026-11-09) — 일정 탭을 "전체" 범위로
  // 열어서 오늘 지난 행사까지 다 보이게 한다. AgendaView는 activeView==='agenda'일
  // 때만 마운트되고 그때마다 readAgendaScope()로 초기값을 읽으므로, 탭을 바꾸기
  // 전에 먼저 써 두면 새로 뜬 AgendaView가 'all'로 시작한다.
  function goToLaterAgenda() {
    writeAgendaScope('all')
    setActiveView('agenda')
  }

  // 일정 뷰에서 행사를 누르면: PC는 지도 위 좌측 팝업 옆에 상세 시트가 떠서 문제
  // 없지만, 모바일은 화면이 좁아 전체화면 일정 패널 위에 시트가 또 겹쳐 뜨는 게
  // 복잡해 보인다는 피드백(2026-09-16) — 화면이 좁을 때만 지도로 돌아가면서
  // 그 위치로 이동한 상세 시트를 보여준다. 860px는 App.css PC 브레이크포인트와 동일.
  function handleAgendaSelect(event) {
    if (window.innerWidth < 860) {
      setActiveView('map')
    }
    handleSearchSelect(event)
  }

  function dismissIntro() {
    setIntroSeen(true)
    try {
      localStorage.setItem(INTRO_SEEN_KEY, '1')
    } catch {
      // 저장이 막힌 환경 — 이번 방문 동안만 닫힌 채로 둔다
    }
  }

  // 탭을 바꾸면 열려 있던 행사 상세는 닫는다 — 안 닫으면 일정·제보 화면 위에 지도
  // 화면의 시트가 그대로 덮여 남는다(배포본에서 확인, 2026-10-02).
  function handleTabChange(view) {
    if (view !== activeView) setSelectedGroup(null)
    setGuideOpen(false)
    setActiveView(view)
  }

  // 내 위치 — one-shot. 버튼을 다시 누르면 재요청(§2-2).
  function handleLocateMe() {
    if (!navigator.geolocation) {
      showToast('error', '이 브라우저는 위치 확인을 지원하지 않아요.')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude }
        setMe(next)
        setLocating(false)

        const kakao = window.kakao
        const map = mapObjRef.current
        if (map && kakao) {
          const position = new kakao.maps.LatLng(next.lat, next.lng)
          map.panTo(position)
          if (meOverlayRef.current) {
            meOverlayRef.current.setPosition(position)
          } else {
            meOverlayRef.current = createMeOverlay(kakao, map, position)
          }
        }
      },
      () => {
        setLocating(false)
        showToast('error', '위치 권한이 필요해요. 브라우저 설정에서 허용해 주세요.')
      },
      { enableHighAccuracy: true, timeout: 8000 },
    )
  }

  function handleRefreshMarkersQuietly() {
    if (mapObjRef.current && window.kakao) {
      fetchAndRenderMarkers(mapObjRef.current, window.kakao, { silent: true })
    }
  }

  // "다시 시도" — 조용한 폴링과 달리 로딩 표시를 보여줘야 해서 silent 아님.
  // 지도 자체를 못 띄운 경우(SDK 실패)는 다시 받을 방법이 없어 페이지를 새로 연다.
  function handleRetryMarkers() {
    if (mapObjRef.current && window.kakao) {
      fetchAndRenderMarkers(mapObjRef.current, window.kakao)
    } else {
      window.location.reload()
    }
  }

  // admin에서 제보를 정리하는 등 내가 아닌 곳에서 상태가 바뀔 수 있다. 탭으로
  // 돌아올 때마다(백그라운드 갔다 오거나, 폰 화면 껐다 켰을 때) 조용히 한 번 더
  // 받아오는 것에 더해, "보고 있는 화면이 알아서 갱신되길" 기대하는 라이브성
  // 기능이라 45초 폴링도 같이 켠다(2026-09-14. 탭이 안 보일 땐 건너뛴다).
  useEffect(() => {
    function handleVisibility() {
      if (document.visibilityState === 'visible') handleRefreshMarkersQuietly()
    }
    document.addEventListener('visibilitychange', handleVisibility)

    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') handleRefreshMarkersQuietly()
    }, 45000)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      clearInterval(intervalId)
    }
  }, [])

  const mapFailed = status === 'error' || status === 'no-key'
  // 지도 가운데 상태 카드 — Figma "02 지도 상태". 한 번에 하나만 보인다.
  // 첫 방문 안내 카드(Figma 270:795) — 핀이 실제로 보일 때만, 다른 것을 보고 있지 않을 때만.
  const introVisible =
    !introSeen && status === 'ready' && markerCount > 0 && !noResultQuery && !selectedGroup && activeView === 'map'

  const firstLoad = status === 'loading' || (status === 'ready' && markersLoading && allEvents.length === 0)
  const loadFailed = status === 'ready' && !markersLoading && markersFetchFailed && allEvents.length === 0
  // markerCount는 F26부터 오늘 기준이라, 0건이어도 "내일부터" 행사가 있으면 아예
  // 아무것도 없는 게 아니다 — 그럴 땐 일반 빈 상태 대신 "오늘 남은 행사가 없어요"
  // 카드(아래 todayEmptyCard)를 보여준다.
  const nothingToShow = status === 'ready' && !markersLoading && !markersFetchFailed && markerCount === 0 && laterCount === 0
  const todayEmptyCard =
    status === 'ready' && !markersLoading && !markersFetchFailed && !noResultQuery && todayEventsLeft === 0 && laterCount > 0

  return (
    <div className="map-view">
      {/* 지도와 그 위에 뜨는 것(패널·시트·버튼)은 전부 map-stage 안에 둔다. 탭바는
          map-stage 아래 형제라서, 안쪽 요소는 탭바 높이를 몰라도 탭바와 겹치지
          않는다(2026-10-02 — 일정/제보 탭에서 탭바 위로 지도가 비치고, 상세
          시트 하단이 탭바에 가려지던 문제 해결). */}
      <div className="map-stage">
        <div ref={mapContainerRef} className="map-container" />

        {/* 하단에 몰려서 화면이 무겁다는 실사용 피드백(2026-09-23) — 의견 보내기를
            상단 좌측으로 옮겨 상/하 무게를 나눈다. 지도/일정 전환은 상태는 activeView
            하나, 모바일은 전체화면 전환·PC는 지도 위 플로팅 패널로 표현만 다르다. */}
        {status === 'ready' && (
          <button
            type="button"
            className="feedback-fab"
            onClick={() => setFeedbackOpen(true)}
            aria-label="의견 보내기"
            title="의견 보내기"
          >
            <FeedbackIcon />
          </button>
        )}

        {status === 'ready' && (
          <div className="view-toggle">
            <button
              type="button"
              className={`view-toggle-btn${activeView === 'map' ? ' view-toggle-btn--active' : ''}`}
              onClick={() => setActiveView('map')}
            >
              지도
            </button>
            <button
              type="button"
              className={`view-toggle-btn${activeView === 'agenda' ? ' view-toggle-btn--active' : ''}`}
              onClick={() => setActiveView('agenda')}
            >
              일정
            </button>
          </div>
        )}

        {/* 지도 상단 — F26(2026-11-09 확정, 모바일만): 1줄 칩 줄(맨 앞 돋보기, 누르면
            검색창으로 바뀜) + 2줄 상태 알약("오늘 N건 | 내일부터 N건 ›") + 핀 안내.
            PC는 F26 범위 밖(사용자 결정 — "PC 레이아웃 밀도는 나중으로") — 예전과
            같은 중앙 떠 있는 검색 카드를 그대로 쓴다(.map-search-row PC 규칙이
            searchOpen과 무관하게 항상 보이게 덮어씀, .map-search-close는 PC에서
            숨김). 두 블록을 형제로 둬서(검색 토글이 .map-filter-area만 숨기고 켜고)
            PC css가 전처럼 그대로 먹는다. */}
        {!mapFailed && (
          <div className={`map-top${toast ? ' map-top--toast' : ''}${selectedGroup ? ' map-top--under-sheet' : ''}`}>
            {specialPeriod?.active && (
              <div className="event-date-chip t-caption">
                <span className="event-date-chip-dot" />
                {specialPeriod.name}
                {specialPeriod.start_date && ` · ${formatChipRange(specialPeriod.start_date, specialPeriod.end_date)}`}
              </div>
            )}
            <div className={`map-search-row${searchOpen ? ' map-search-row--open' : ''}`}>
              <SearchPanel key={searchKey} onSelect={handleSearchSelect} me={me} onNoResults={setNoResultQuery} />
              <button
                type="button"
                className="map-search-close"
                onClick={() => setSearchOpen(false)}
                aria-label="검색 닫기"
              >
                ✕
              </button>
            </div>
            {/* 분류 칩 줄 + 상태 알약 + 핀 안내 — 지도를 끌거나 확대/축소하는 동안,
                그리고 검색 중일 때(F26) 전부 숨긴다. */}
            <div
              className={`map-filter-area${chipsHidden ? ' map-filter-area--hidden' : ''}${searchOpen ? ' map-filter-area--search-open' : ''}`}
            >
              <FilterChips
                filter={filter}
                onToggleCat={toggleCat}
                onToggleFood={toggleFood}
                onOpenSheet={() => setFilterSheetOpen(true)}
                onReset={resetFilterWithUndo}
                showFood={foodFieldExists}
                onOpenSearch={() => setSearchOpen(true)}
              />
              <div className="map-status-badge" ref={guideRef}>
                {noResultQuery ? (
                  <span className="map-status-pill t-badge">
                    <span className="map-status-dot map-status-dot--ended" aria-hidden="true" />
                    <span aria-hidden="true">0건</span>
                    <span className="sr-only">검색 결과 0건</span>
                  </span>
                ) : (
                  activeMarkerCount > 0 && (
                    <span className="map-status-pill t-badge">
                      <span
                        className={`map-status-dot${isFilterActive(filter) ? ' map-status-dot--filtered' : ''}`}
                        aria-hidden="true"
                      />
                      <span aria-hidden="true">오늘 {activeMarkerCount}건</span>
                      <span className="sr-only">
                        {filter.cats.length > 0
                          ? `오늘 관심 분류 ${activeMarkerCount}건 표시 중`
                          : filter.food
                            ? `오늘 식사·간식 있는 행사 ${activeMarkerCount}건 표시 중`
                            : `오늘 행사 ${activeMarkerCount}건 표시 중`}
                      </span>
                      {/* "내일부터 N건" — F26, 0건이면 칸 자체를 숨긴다. */}
                      {laterCount > 0 && (
                        <>
                          <span className="map-status-divider" aria-hidden="true" />
                          <button type="button" className="map-status-later" onClick={goToLaterAgenda}>
                            내일부터 {laterCount}건 ›
                          </button>
                        </>
                      )}
                    </span>
                  )
                )}
                <button
                  type="button"
                  className={`map-guide-btn${guideOpen ? ' map-guide-btn--open' : ''}`}
                  onClick={() => setGuideOpen((v) => !v)}
                  aria-label="핀 안내"
                  aria-expanded={guideOpen}
                >
                  ?
                </button>
                {guideOpen && <PinGuidePopup onClose={() => setGuideOpen(false)} />}
              </div>
            </div>
          </div>
        )}

        {activeView === 'agenda' && (
          <div className="agenda-panel" ref={agendaPanelRef}>
            <div className="agenda-panel-header">
              {/* 모바일: 제보 화면과 같은 공통 제목 줄(PageHeader). PC: 팝업 제목 + 닫기.
                  어느 쪽을 보일지는 App.css 브레이크포인트에서 정한다. */}
              <PageHeader title="일정" />
              <h2 className="agenda-panel-title">전체 일정</h2>
              <button
                type="button"
                className="agenda-panel-close"
                onClick={() => setActiveView('map')}
                aria-label="닫기"
              >
                ✕
              </button>
            </div>
            <div className="agenda-panel-scroll">
              {/* 끝난 행사를 빼지 않고 그대로 넘긴다 — AgendaView가 직접 나눠서
                  맨 아래 "지난 행사" 섹션으로 보여준다(F10, 2026-10-15). 구간형
                  행사(F18)는 길 상황이라 일정에 안 넣는다. */}
              <AgendaView
                events={allEvents.filter((e) => !isZoneEvent(e))}
                now={now}
                onSelect={handleAgendaSelect}
                loading={!mapFailed && markersLoading}
                error={mapFailed || (!markersLoading && markersFetchFailed && allEvents.length === 0)}
                onRetry={handleRetryMarkers}
                onGoMap={() => setActiveView('map')}
                filter={filter}
                onToggleCat={toggleCat}
                onToggleFood={toggleFood}
                onOpenFilterSheet={() => setFilterSheetOpen(true)}
                onResetFilter={resetFilterWithUndo}
                showFood={foodFieldExists}
              />
            </div>
          </div>
        )}

        {/* 제보 화면은 성공·실패를 화면 안에서 직접 보여주므로 토스트를 띄우지 않는다.
            다른 탭에 다녀와도 쓰던 글이 남도록 항상 띄워 두고 hidden으로만 가린다. */}
        <ReportView
          hidden={activeView !== 'report'}
          kind={reportKind}
          onKindChange={setReportKind}
          onGoMap={() => setActiveView('map')}
        />

        {status === 'no-key' && (
          <div className="map-overlay">
            <p>Kakao Maps 키가 설정되지 않았습니다.</p>
            <p className="map-overlay-hint">
              frontend/.env.example을 복사해 frontend/.env를 만들고
              VITE_KAKAO_JS_KEY 값을 채워주세요.
            </p>
          </div>
        )}

        {firstLoad && (
          <div className="map-card map-card--narrow" role="status">
            <span className="map-card-spinner">
              <SpinnerArcIcon />
            </span>
            <p className="t-heading map-card-title">지도를 불러오고 있어요</p>
            <p className="t-caption map-card-desc">
              캠퍼스 지도와 행사 정보를 확인하고 있어요.
              <br />
              잠시만 기다려 주세요.
            </p>
          </div>
        )}

        {loadFailed && (
          <div className="map-card" role="alert">
            <span className="map-card-icon">
              <CircleAlertIcon />
            </span>
            <p className="t-heading map-card-title">행사 정보를 불러오지 못했어요</p>
            <p className="t-caption map-card-desc">
              인터넷 연결을 확인한 뒤 다시 시도해 주세요.
              <br />
              일정과 제보 메뉴는 계속 사용할 수 있어요.
            </p>
            <button type="button" className="btn btn--primary btn--hug t-button" onClick={handleRetryMarkers}>
              다시 시도
            </button>
          </div>
        )}

        {noResultQuery && !loadFailed && !firstLoad && (
          <div className="map-card map-card--search">
            <span className="map-card-icon">
              <SearchXIcon />
            </span>
            <p className="t-heading map-card-title">‘{noResultQuery}’ 검색 결과가 없어요</p>
            <p className="t-caption map-card-desc">
              행사 이름이나 건물 이름을 확인해 주세요.
              <br />
              검색을 지우면 전체 행사를 볼 수 있어요.
            </p>
            <button
              type="button"
              className="btn btn--primary btn--hug t-button"
              onClick={() => {
                setNoResultQuery(null)
                setSearchKey((k) => k + 1)
              }}
            >
              검색 지우기
            </button>
          </div>
        )}

        {nothingToShow && !noResultQuery && (
          <div className="map-card map-card--narrow">
            <p className="t-heading map-card-title">지금 표시할 행사가 없어요</p>
            <p className="t-caption map-card-desc">
              다가오는 행사가 등록되면 여기에 표시돼요.
              <br />
              지도에 없는 행사를 알고 있다면 알려주세요.
            </p>
            {/* 빈 화면에서 할 수 있는 다음 행동을 하나 준다 */}
            <button type="button" className="btn btn--primary btn--hug t-button" onClick={() => {
                // PC에는 제보 탭이 없다 — 기존 의견 보내기 창을 연다(App.css 브레이크포인트와 동일).
                if (window.innerWidth >= 860) {
                  setFeedbackOpen(true)
                  return
                }
                setReportKind('event')
                setActiveView('report')
              }}
            >
              행사 제보하기
            </button>
          </div>
        )}

        {/* "오늘 남은 행사가 없어요" 빈 상태(F26, Figma 433:2505) — 전부 끝났거나
            원래 오늘 행사가 없을 때. nothingToShow와 달리 내일부터는 행사가 있다. */}
        {todayEmptyCard && (
          <div className="map-card map-card--narrow">
            <p className="t-heading map-card-title">오늘 남은 행사가 없어요</p>
            <p className="t-caption map-card-desc">내일은 행사 {laterCount}건이 있어요.</p>
            <button type="button" className="btn btn--primary btn--hug t-button" onClick={goToLaterAgenda}>
              일정에서 내일 행사 보기
            </button>
          </div>
        )}

        {status === 'error' && (
          <div className="map-overlay">
            <p>지도를 불러오지 못했습니다.</p>
            <p className="map-overlay-hint">{errorMessage}</p>
          </div>
        )}

        {/* Figma Toast(13:9) — 점 + 메시지(+ 동작). 모바일은 검색창 바로 아래 왼쪽. */}
        {toast && (
          <div
            className={`map-toast${toast.type === 'error' ? ' map-toast--error' : ''}${
              specialPeriod?.active ? ' map-toast--with-chip' : ''
            }`}
            role="status"
          >
            <span className="map-toast-dot" />
            <span className="t-body-sm map-toast-message">{toast.message}</span>
            {toast.actionLabel && (
              <button
                type="button"
                className="t-button map-toast-action"
                onClick={() => {
                  toast.onAction?.()
                  dismissToast()
                }}
              >
                {toast.actionLabel}
              </button>
            )}
          </div>
        )}

        {/* 지도 아래쪽에 쌓이는 것들 — 내 위치 버튼, 그 아래 첫 방문 안내 카드.
            한 줄로 쌓아 두면 카드 높이가 달라져도 버튼이 카드에 가려지지 않는다. */}
        <div className="map-bottom">
        {/* F26(Figma 433:2641) — "오늘 남은 행사 없음" 카드가 떠 있는 동안은 오른쪽
            아래 버튼(새로고침·내 위치·추가)도 같이 숨긴다. */}
        {!mapFailed && !todayEmptyCard && (
          <div className="map-controls">
            {/* 전체 새로고침(2026-10-17 피드백) — 소리 없이 다시 받아오는 45초 폴링과
                달리, 눌렀을 때 바로 반응이 보이길 바라는 사용자 조작이라 새로고침(reload) */}
            <button
              type="button"
              className="map-ctl-btn"
              onClick={() => window.location.reload()}
              aria-label="새로고침"
              title="새로고침"
            >
              <RefreshIcon />
            </button>
            <button
              type="button"
              className="map-ctl-btn map-ctl-btn--location"
              onClick={handleLocateMe}
              disabled={locating}
              aria-busy={locating || undefined}
              aria-label={locating ? '내 위치 찾는 중' : '내 위치'}
              title="내 위치"
            >
              {/* 위치를 찾는 몇 초 동안 눌린 것이 반영됐음을 보여 준다 */}
              {locating ? <span className="map-ctl-spinner" /> : <LocationIcon />}
            </button>
            {onAddClick && (
              <button
                type="button"
                className="map-ctl-btn"
                onClick={onAddClick}
                aria-label="공지 등록"
                title="공지 등록"
              >
                <AddIcon />
              </button>
            )}
          </div>
        )}

        {introVisible && (
          <section className="intro-card" aria-label="Map-It 안내">
            <div className="intro-card-copy">
              <p className="t-badge intro-card-eyebrow">Map-It</p>
              <p className="t-heading intro-card-title">KAIST 행사를 지도에서 찾아보세요</p>
              <p className="t-body-sm intro-card-desc">
                핀을 누르면 시간과 장소가 나와요.
                <br />
                지도에 없는 행사는 제보 탭에서 알려 주세요.
              </p>
            </div>
            <button type="button" className="btn btn--primary t-button" onClick={dismissIntro}>
              확인
            </button>
          </section>
        )}
        </div>

        {filterSheetOpen && (
          <FilterSheet
            filter={filter}
            counts={categoryCounts}
            onToggleCat={toggleCat}
            onToggleZones={toggleZones}
            onReset={resetFilter}
            onDone={() => setFilterSheetOpen(false)}
          />
        )}

        <MarkerDetailSheet
          group={selectedGroup}
          subIndex={selectedIndex}
          onSubIndexChange={setSelectedIndex}
          onClose={() => setSelectedGroup(null)}
          me={me}
          now={now}
          onReportSuccess={(message) => showToast('success', message)}
          onReportError={(message) => showToast('error', message)}
          onRefreshMarkers={handleRefreshMarkersQuietly}
        />

        {feedbackOpen && (
          <FeedbackSheet
            onClose={() => setFeedbackOpen(false)}
            onSent={(message) => showToast('success', message)}
            onError={(message) => showToast('error', message)}
          />
        )}
      </div>

      {/* 탭바는 지도 상태와 상관없이 항상 보인다 — 지도를 못 불러와도 일정·제보는 쓸 수 있다 */}
      <TabBar active={activeView} onChange={handleTabChange} />
    </div>
  )
}
