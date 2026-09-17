import { useEffect, useRef, useState } from 'react'
import { getMarkers } from '../api'
import MarkerDetailSheet from './MarkerDetailSheet'
import SearchPanel from './SearchPanel'
import FilterChips from './FilterChips'
import FeedbackSheet from './FeedbackSheet'
import AgendaView from './AgendaView'
import { LocationIcon, FeedbackIcon, AddIcon, SurveyIcon } from '../icons'
import { categorize, categoryMeta } from '../categories'
import { isLiveNow } from '../eventFormat'
import { useOutsideClick } from '../useOutsideClick'

// "지금 진행 중"(LIVE) 재계산 주기 — 데이터가 분(HH:MM) 단위라 1분이면 충분하고,
// 45초 마커 폴링과 별개로 돈다(폴링 없이도 시간 경과만으로 LIVE 상태가 바뀌어야
// 하므로). docs 백엔드 제안(2026-09-16): 서버 계산 대신 클라이언트 시각 기준.
const LIVE_TICK_MS = 60000

const KAKAO_APP_KEY = import.meta.env.VITE_KAKAO_JS_KEY

// 종료 제보가 몇 건 모이면 마커를 회색 + "종료됨"으로 볼지. Worker ENDED_THRESHOLD와
// 값을 맞춰둘 것(docs/FRONTEND_POKA.md §5) — Worker는 더 이상 자동 만료시키지 않고
// 카운트만 내려주므로, 회색 전환 판단은 여기(프론트)에서 한다.
const ENDED_THRESHOLD = Number(import.meta.env.VITE_ENDED_THRESHOLD ?? '2')

// 카포전(POKA WAR 2026, POSTECH 개최) 배포판 기본 중심 — POSTECH 캠퍼스 bbox
// (36.0076,129.3103,36.0284,129.3290, scripts/push_kapo_venues.py 참고) 중심점.
// KAIST 캠퍼스로 돌아가려면 { lat: 36.369, lng: 127.3615 }.
const MAP_CENTER = { lat: 36.018, lng: 129.32 }

// 지도를 캠퍼스 밖으로 못 나가게(docs/KAPOWAR_PLAN.md "바로 반영") — Kakao Maps는
// Google처럼 restriction 옵션이 없어서, 드래그가 끝날 때 중심 좌표가 bbox를 벗어나면
// 다시 안으로 당겨오는 방식으로 구현한다. 전체 뷰포트가 아니라 "중심점" 기준 —
// 줌아웃하면 캠퍼스 밖이 화면에 보이는 것 자체는 막을 수 없고(그럴 필요도 없음),
// 드래그로 아예 캠퍼스 밖으로 떠나버리는 것만 막는다.
//
// 순수 캠퍼스 bbox(36.0076,129.3103,36.0284,129.3290)로는 야구 경기 장소(포항야구장,
// 129.3593 — 캠퍼스에서 동쪽으로 약 2.7km 떨어진 실제 경기장)에 도달을 못 해서
// (2026-09-14 실사용 피드백) 동쪽으로 크게 넓혔다. "캠퍼스만"이 아니라
// "카포전 장소 전체 + 약간의 여유"로 범위를 다시 정의.
const CAMPUS_BOUNDS = { swLat: 36.003, swLng: 129.308, neLat: 36.03, neLng: 129.362 }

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

// 같은 건물(같은 좌표)에서 여러 행사가 열리면 마커가 겹쳐서 뒤엣것만 보인다.
// 좌표를 소수점 5자리(~1m)로 묶어서 한 위치의 행사들을 그룹으로 만든다.
function groupEventsByLocation(events) {
  const groups = new Map()
  for (const e of events) {
    if (e.lat == null || e.lng == null) continue
    const key = `${e.lat.toFixed(5)},${e.lng.toFixed(5)}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(e)
  }
  return [...groups.values()]
}

function isEnded(event, threshold) {
  return (event.ended_reports || 0) >= threshold
}

// 확대/축소할 때 핀 크기도 같이 바뀌게 — CustomOverlay는 화면 픽셀 고정이라
// 기본적으로는 줌 레벨과 무관하게 항상 같은 크기로 보인다. level=4(기본값)를
// 1.0배로 두고, 확대(level↓)하면 커지고 축소(level↑)하면 작아지되 너무
// 크거나 작아지지 않게 clamp. .map-container 에 CSS 변수(--pin-scale)로
// 꽂아두면 그 안의 모든 핀(.map-pin, .map-pin-me)에 상속돼서 개별 핀을
// 순회할 필요가 없다.
const PIN_BASE_LEVEL = 4
function pinScaleForLevel(level) {
  const scale = 1 + (PIN_BASE_LEVEL - level) * 0.15
  return Math.min(1.4, Math.max(0.6, scale))
}

// 마커는 전부 CustomOverlay 핀으로 통일한다 — Kakao 기본 Marker는 이미지가 고정이라
// 색을 못 바꾸는데, 활성/종료(회색)/겹침을 CSS로 제어하려면 통일이 필요하다(§3-1).
// 단일 마커는 종목 카테고리가 잡히면 아이콘(🎮❓⚽🎉)을, 안 잡히면 기존 흰 점을 보여준다
// (docs/KAPOWAR_PLAN.md "바로 반영"). 경기 결과(event.result: 'kaist'|'postech'|null,
// admin 페이지에서 입력)가 있으면 active/ended 대신 핀 색 자체가 학교색이 된다
// (카이스트=파랑/포스텍=빨강, 공식 브랜드 컬러 — tokens.css. 처음엔 깃발 오버레이였는데
// 안 예쁘다는 피드백으로 2026-09-14 리컬러 방식으로 교체). 자동 갱신은 아래 폴링 참고.
function renderMarkerGroups(map, kakao, groups, onGroupClick, threshold, now) {
  return groups.map((group) => {
    const position = new kakao.maps.LatLng(group[0].lat, group[0].lng)
    const isCluster = group.length > 1
    const event = isCluster ? null : group[0]
    // 겹친 행사들이 전부 같은 카테고리면(예: 개막식/교류공연/폐막식 전부 부스·공연,
    // AI e-Sports 결승/e-Sports 전부 IT 종목) 숫자 뱃지 대신 그 카테고리로 대표한다
    // (2026-09-16 피드백 — "몇 개 겹친 것보다 카테고리로 대표하는 게 낫겠다").
    const sharedCategory = isCluster
      ? [...new Set(group.map((e) => categorize(e.title)))]
      : null
    const clusterCategory =
      sharedCategory && sharedCategory.length === 1 && sharedCategory[0] ? sharedCategory[0] : null
    const kind = isCluster
      ? clusterCategory
        ? 'active'
        : 'cluster'
      : event.result === 'kaist' || event.result === 'postech'
        ? event.result
        : isEnded(event, threshold)
          ? 'ended'
          : 'active'

    const el = document.createElement('div')
    el.className = `map-pin map-pin--${kind}`

    if (isCluster && !clusterCategory) {
      el.classList.add('t-badge')
      el.textContent = String(group.length)
      el.title = `이 위치의 행사 ${group.length}건`
    } else if (isCluster && clusterCategory) {
      const cat = categoryMeta(clusterCategory)
      el.title = `이 위치의 행사 ${group.length}건 · ${cat.label}`
      const icon = document.createElement('span')
      icon.className = 'map-pin-icon'
      icon.textContent = cat.emoji
      el.appendChild(icon)
    } else {
      el.title = event.title
      const cat = categoryMeta(categorize(event.title))
      if (cat) {
        const icon = document.createElement('span')
        icon.className = 'map-pin-icon'
        icon.textContent = cat.emoji
        el.appendChild(icon)
      } else {
        const dot = document.createElement('span')
        dot.className = 'map-pin-dot'
        el.appendChild(dot)
      }
    }
    // "지금 진행 중"(LIVE) — 그룹 안에 하나라도 지금 시간대에 걸치는 행사가 있으면
    // 핀 모서리에 작은 빨간 점을 얹는다. 28px 핀에 "LIVE" 텍스트 배지는 너무 작아서
    // 안 예뻐서(Figma 48px 시안 기준이었음), 지도 핀은 점으로만 표시하고 텍스트
    // 배지는 상세 시트/아젠다 뷰에서 보여준다(2026-09-16 시안 확정).
    if (group.some((e) => isLiveNow(e, now))) {
      const live = document.createElement('span')
      live.className = 'map-pin-live'
      el.appendChild(live)
    }

    el.addEventListener('click', () => onGroupClick(group))

    return new kakao.maps.CustomOverlay({
      map,
      position,
      content: el,
      xAnchor: 0.5,
      yAnchor: 0.5,
      zIndex: isCluster ? 6 : 5,
      clickable: true,
    })
  })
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

export default function MapView({ onAddClick }) {
  const mapContainerRef = useRef(null)
  const mapObjRef = useRef(null)
  const markerInstancesRef = useRef([])
  const meOverlayRef = useRef(null)
  const toastTimerRef = useRef(null)
  const allEventsRef = useRef([]) // 마지막으로 받아온 전체 목록 — 필터 바뀔 때 재조회 없이 재사용
  const boundaryToastAtRef = useRef(0) // 캠퍼스 이탈 토스트 스팸 방지용 타임스탬프
  const agendaPanelRef = useRef(null)

  const [status, setStatus] = useState('loading') // loading | ready | error | no-key
  const [errorMessage, setErrorMessage] = useState('')
  const [markerCount, setMarkerCount] = useState(0)
  // 한 번에 하나의 위치를 연다. 그 위치에 행사가 1건이면 배열 길이 1, 겹쳐 있으면 N.
  const [selectedGroup, setSelectedGroup] = useState(null)
  const [markersLoading, setMarkersLoading] = useState(true)
  const [me, setMe] = useState(null) // { lat, lng } | null — 내 위치, one-shot
  const [locating, setLocating] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  // 설문 배너(옵션 C 확정, 2026-09-17) — 닫으면 완전히 사라지지 않고 컨트롤 버튼
  // 줄의 작은 버튼으로 접힌다. 닫은 상태는 기기에 저장해서 앱을 다시 열어도
  // 안 뜬다(반복 노출로 거슬리지 않게, 그래도 참여율이 목표라 완전히 숨기진 않음).
  const [surveyDismissed, setSurveyDismissed] = useState(() => {
    try {
      return localStorage.getItem('mapit:surveyBannerDismissed') === '1'
    } catch {
      return false
    }
  })

  function dismissSurveyBanner() {
    setSurveyDismissed(true)
    try {
      localStorage.setItem('mapit:surveyBannerDismissed', '1')
    } catch {
      // localStorage 막힌 환경 — 이번 세션에서만 접힌 채로 유지되고 기능은 그대로 동작
    }
  }
  const [activeCategory, setActiveCategory] = useState(null) // null=전체
  // 45초 폴링(아래)의 setInterval 콜백이 마운트 시점의 activeCategory(=null)에
  // stale closure로 갇혀서, 필터를 바꿔도 폴링이 계속 "전체"로 렌더해버리던 버그
  // (2026-09-17 사용자 리포트) — ref는 재렌더 없이 항상 최신값을 읽을 수 있어서
  // 오래된 클로저에서 호출돼도 최신 필터를 본다.
  const activeCategoryRef = useRef(activeCategory)
  activeCategoryRef.current = activeCategory
  // 지도/일정(아젠다) 뷰 전환 — 모바일은 전체화면 전환, PC는 지도 위 플로팅
  // 패널(오버레이)로 표현만 다르고 상태는 하나(2026-09-16, 백엔드와 합의한 구조).
  const [activeView, setActiveView] = useState('map') // 'map' | 'agenda'
  // "지금 진행 중"(LIVE) 재계산용 시계 — 1분마다 갱신되면 핀/시트/아젠다가 같이 갱신된다.
  const [now, setNow] = useState(() => new Date())
  // activeCategoryRef와 같은 이유로 — 45초 폴링의 stale closure가 마운트 시점의
  // now(과거 시각)로 LIVE 판정을 되돌려버리지 않도록.
  const nowRef = useRef(now)
  nowRef.current = now
  const [allEvents, setAllEvents] = useState([]) // 아젠다 뷰용(지도 핀은 ref+명령형 렌더 유지)
  // 제보 완료/실패, 마커 로드 실패를 전부 이 토스트 하나로 처리한다.
  // { type: 'success' | 'error', message, actionLabel?, onAction? }
  const [toast, setToast] = useState(null)

  function showToast(type, message, opts = {}) {
    clearTimeout(toastTimerRef.current)
    setToast({ type, message, ...opts })
    // 액션 버튼(예: "다시 시도")이 있는 토스트만 사용자가 누르거나 다음 토스트가
    // 뜰 때까지 유지하고, 그 외에는 짧게 보여주고 자동으로 닫는다.
    if (!opts.actionLabel) {
      toastTimerRef.current = setTimeout(() => setToast(null), 2600)
    }
  }

  function dismissToast() {
    clearTimeout(toastTimerRef.current)
    setToast(null)
  }

  // 캐시된 events에 현재 필터(activeCategory)를 적용해서 다시 그린다 — 네트워크 요청 없음.
  function renderPins(map, kakao, events) {
    const category = activeCategoryRef.current
    const filtered = category ? events.filter((e) => categorize(e.title) === category) : events
    markerInstancesRef.current.forEach((m) => m.setMap(null))
    const groups = groupEventsByLocation(filtered)
    markerInstancesRef.current = renderMarkerGroups(
      map,
      kakao,
      groups,
      setSelectedGroup,
      ENDED_THRESHOLD,
      nowRef.current,
    )
    setMarkerCount(filtered.filter((e) => e.lat != null && e.lng != null).length)
  }

  // silent=true면 로딩/에러 UI 없이 조용히 재조회(제보 성공 후 핀 색 갱신용).
  function fetchAndRenderMarkers(map, kakao, { silent = false } = {}) {
    if (!silent) setMarkersLoading(true)
    getMarkers()
      .then((events) => {
        allEventsRef.current = events
        setAllEvents(events) // 아젠다 뷰는 일반 React 렌더라 ref 대신 state로도 들고 있는다
        renderPins(map, kakao, events)
        if (!silent) dismissToast()
      })
      .catch(() => {
        if (!silent) {
          showToast('error', '마커를 불러오지 못했어요.', {
            actionLabel: '다시 시도',
            onAction: () => fetchAndRenderMarkers(map, kakao),
          })
        }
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

    loadKakaoSdk(KAKAO_APP_KEY)
      .then((kakao) => {
        if (cancelled || !mapContainerRef.current) return
        const map = new kakao.maps.Map(mapContainerRef.current, {
          center: new kakao.maps.LatLng(MAP_CENTER.lat, MAP_CENTER.lng),
          level: PIN_BASE_LEVEL,
        })
        mapObjRef.current = map
        setStatus('ready')
        fetchAndRenderMarkers(map, kakao)

        const applyPinScale = () => {
          mapContainerRef.current?.style.setProperty('--pin-scale', pinScaleForLevel(map.getLevel()))
        }
        applyPinScale()
        kakao.maps.event.addListener(map, 'zoom_changed', applyPinScale)

        kakao.maps.event.addListener(map, 'dragend', () => {
          if (clampCenterToCampus(kakao, map)) {
            const now = Date.now()
            if (now - boundaryToastAtRef.current > 4000) {
              boundaryToastAtRef.current = now
              showToast('error', '캠퍼스 밖으로는 이동할 수 없어요.')
            }
          }
        })
      })
      .catch((err) => {
        if (cancelled) return
        setErrorMessage(err.message)
        setStatus('error')
      })

    return () => {
      cancelled = true
    }
  }, [])

  // 필터 칩을 누르거나(재조회 없이 캐시로 다시 그림) 1분 시계가 틱할 때(LIVE 판정
  // 갱신) 핀을 다시 그린다.
  useEffect(() => {
    if (mapObjRef.current && window.kakao) {
      renderPins(mapObjRef.current, window.kakao, allEventsRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCategory, now])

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
    setSelectedGroup([event])
    if (mapObjRef.current && event.lat != null && event.lng != null) {
      mapObjRef.current.panTo(new window.kakao.maps.LatLng(event.lat, event.lng))
    }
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

  // admin에서 제보를 정리하거나 경기 결과(깃발)를 입력하는 등 내가 아닌 곳에서
  // 상태가 바뀔 수 있다. 탭으로 돌아올 때마다(백그라운드 갔다 오거나, 폰 화면
  // 껐다 켰을 때) 조용히 한 번 더 받아오는 것에 더해, 경기 결과는 "보고 있는
  // 화면이 알아서 갱신되길" 기대하는 라이브성 기능이라 45초 폴링도 같이 켠다
  // (2026-09-14 — 이전엔 상시 폴링이 과하다고 봤는데, 결과 반영이 안 되는
  // 것처럼 보인다는 피드백으로 재검토함. 탭이 안 보일 땐 건너뛴다).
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

  return (
    <div className="map-view">
      <div ref={mapContainerRef} className="map-container" />

      {status === 'ready' && (
        <div className="map-date-chip">
          <span className="chip-dot" />
          포스텍·카이스트 학생대제전 · 9/18–19
        </div>
      )}

      {/* 지도/일정 전환 — 상태는 activeView 하나, 모바일은 전체화면 전환·PC는 지도 위
          플로팅 패널로 표현만 다르다(App.css 참고, 2026-09-16 확정). */}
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

      {status === 'ready' && (
        <div className="map-toolbar">
          <SearchPanel onSelect={handleSearchSelect} me={me} />
          <FilterChips active={activeCategory} onChange={setActiveCategory} />
        </div>
      )}

      {status === 'ready' && activeView === 'agenda' && (
        <div className="agenda-panel" ref={agendaPanelRef}>
          <div className="agenda-panel-header">
            <h2>카포전 일정</h2>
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
            <AgendaView events={allEvents} now={now} onSelect={handleAgendaSelect} />
          </div>
        </div>
      )}

      {status === 'no-key' && (
        <div className="map-overlay">
          <p>Kakao Maps 키가 설정되지 않았습니다.</p>
          <p className="map-overlay-hint">
            frontend/.env.example을 복사해 frontend/.env를 만들고
            VITE_KAKAO_JS_KEY 값을 채워주세요.
          </p>
        </div>
      )}

      {status === 'loading' && (
        <div className="map-overlay">
          <div className="spinner" />
          <p>지도를 불러오는 중...</p>
        </div>
      )}

      {status === 'error' && (
        <div className="map-overlay">
          <p>지도를 불러오지 못했습니다.</p>
          <p className="map-overlay-hint">{errorMessage}</p>
        </div>
      )}

      {status === 'ready' && markerCount > 0 && (
        <div className="map-status-badge t-badge">{markerCount}개 행사 표시 중</div>
      )}

      {status === 'ready' && toast && (
        <div className={`map-toast${toast.type === 'error' ? ' map-toast--error' : ''}`}>
          <span className="map-toast-message">{toast.message}</span>
          {toast.actionLabel && (
            <button
              type="button"
              className="map-toast-action"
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

      {status === 'ready' && !markersLoading && !toast && markerCount === 0 && (
        <div className="map-empty-state">
          <p>{activeCategory ? '이 종목엔 표시할 행사가 없어요.' : '지금 표시할 행사가 없어요.'}</p>
          <p className="map-empty-state-hint">
            {activeCategory ? '다른 종목을 골라보세요.' : '다가오는 부스·경기가 등록되면 여기에 표시돼요.'}
          </p>
        </div>
      )}

      {status === 'ready' && (
        <div className={`map-controls${!surveyDismissed ? ' map-controls--banner-open' : ''}`}>
          <button
            type="button"
            className="map-ctl-btn map-ctl-btn--location"
            onClick={handleLocateMe}
            disabled={locating}
            aria-label="내 위치"
            title="내 위치"
          >
            <LocationIcon />
          </button>
          <button
            type="button"
            className="map-ctl-btn"
            onClick={() => setFeedbackOpen(true)}
            aria-label="의견 보내기"
            title="의견 보내기"
          >
            <FeedbackIcon />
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
          {surveyDismissed && (
            <a
              className="map-ctl-btn map-ctl-btn--survey"
              href="/survey"
              target="_blank"
              rel="noreferrer"
              aria-label="설문 참여"
              title="설문 참여"
            >
              <SurveyIcon />
            </a>
          )}
        </div>
      )}

      {/* 설문 참여 배너 — 옵션 C 확정(2026-09-17). X를 누르면 위 컨트롤 버튼 줄의
          작은 초록 버튼으로 접힌다(완전히 숨기지 않음 — 참여율이 목표). */}
      {status === 'ready' && !surveyDismissed && (
        <div className="survey-banner-bar">
          <div className="survey-banner-text">
            <div className="survey-banner-title">설문 참여하고 카포전 즐기기</div>
            <div className="survey-banner-sub">2~3분이면 끝나요</div>
          </div>
          <a className="survey-banner-go" href="/survey" target="_blank" rel="noreferrer">
            참여하기
          </a>
          <button
            type="button"
            className="survey-banner-close"
            onClick={dismissSurveyBanner}
            aria-label="설문 배너 닫기"
          >
            ✕
          </button>
        </div>
      )}

      <MarkerDetailSheet
        group={selectedGroup}
        onClose={() => setSelectedGroup(null)}
        me={me}
        now={now}
        endedThreshold={ENDED_THRESHOLD}
        onReportSuccess={(message) => showToast('success', message)}
        onReportError={(message) => showToast('error', message)}
        onRefreshMarkers={handleRefreshMarkersQuietly}
      />

      {feedbackOpen && (
        <FeedbackSheet
          onClose={() => setFeedbackOpen(false)}
          onSent={() => showToast('success', '의견을 보냈어요. 고마워요!')}
          onError={(message) => showToast('error', message)}
        />
      )}
    </div>
  )
}
