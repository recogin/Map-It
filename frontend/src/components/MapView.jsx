import { useEffect, useRef, useState } from 'react'
import { getMarkers } from '../api'
import MarkerDetailSheet from './MarkerDetailSheet'
import SearchPanel from './SearchPanel'
import FeedbackSheet from './FeedbackSheet'
import { LocationIcon, FeedbackIcon, AddIcon } from '../icons'

const KAKAO_APP_KEY = import.meta.env.VITE_KAKAO_JS_KEY

// 종료 제보가 몇 건 모이면 마커를 회색 + "종료됨"으로 볼지. Worker ENDED_THRESHOLD와
// 값을 맞춰둘 것(docs/FRONTEND_POKA.md §5) — Worker는 더 이상 자동 만료시키지 않고
// 카운트만 내려주므로, 회색 전환 판단은 여기(프론트)에서 한다.
const ENDED_THRESHOLD = Number(import.meta.env.VITE_ENDED_THRESHOLD ?? '2')

// 카포전(POKA WAR 2026, POSTECH 개최) 배포판 기본 중심 — POSTECH 캠퍼스 bbox
// (36.0076,129.3103,36.0284,129.3290, scripts/push_kapo_venues.py 참고) 중심점.
// KAIST 캠퍼스로 돌아가려면 { lat: 36.369, lng: 127.3615 }.
const MAP_CENTER = { lat: 36.018, lng: 129.32 }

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
function renderMarkerGroups(map, kakao, groups, onGroupClick, threshold) {
  return groups.map((group) => {
    const position = new kakao.maps.LatLng(group[0].lat, group[0].lng)
    const isCluster = group.length > 1
    const kind = isCluster ? 'cluster' : isEnded(group[0], threshold) ? 'ended' : 'active'

    const el = document.createElement('div')
    el.className = `map-pin map-pin--${kind}`

    if (isCluster) {
      el.classList.add('t-badge')
      el.textContent = String(group.length)
      el.title = `이 위치의 행사 ${group.length}건`
    } else {
      el.title = group[0].title
      const dot = document.createElement('span')
      dot.className = 'map-pin-dot'
      el.appendChild(dot)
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

  const [status, setStatus] = useState('loading') // loading | ready | error | no-key
  const [errorMessage, setErrorMessage] = useState('')
  const [markerCount, setMarkerCount] = useState(0)
  // 한 번에 하나의 위치를 연다. 그 위치에 행사가 1건이면 배열 길이 1, 겹쳐 있으면 N.
  const [selectedGroup, setSelectedGroup] = useState(null)
  const [markersLoading, setMarkersLoading] = useState(true)
  const [me, setMe] = useState(null) // { lat, lng } | null — 내 위치, one-shot
  const [locating, setLocating] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  // 제보 완료/실패, 마커 로드 실패를 전부 이 토스트 하나로 처리한다.
  // { type: 'success' | 'error', message, actionLabel?, onAction? }
  const [toast, setToast] = useState(null)

  function showToast(type, message, opts = {}) {
    clearTimeout(toastTimerRef.current)
    setToast({ type, message, ...opts })
    if (type === 'success') {
      toastTimerRef.current = setTimeout(() => setToast(null), 2600)
    }
    // error 토스트는 "다시 시도" 같은 액션이 있을 수 있어 자동으로 안 닫는다 —
    // 다음 토스트가 뜨거나 사용자가 액션을 누를 때 닫힌다.
  }

  function dismissToast() {
    clearTimeout(toastTimerRef.current)
    setToast(null)
  }

  // silent=true면 로딩/에러 UI 없이 조용히 재조회(제보 성공 후 핀 색 갱신용).
  function fetchAndRenderMarkers(map, kakao, { silent = false } = {}) {
    if (!silent) setMarkersLoading(true)
    getMarkers()
      .then((events) => {
        markerInstancesRef.current.forEach((m) => m.setMap(null))
        const groups = groupEventsByLocation(events)
        markerInstancesRef.current = renderMarkerGroups(map, kakao, groups, setSelectedGroup, ENDED_THRESHOLD)
        setMarkerCount(events.filter((e) => e.lat != null && e.lng != null).length)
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

  function handleSearchSelect(event) {
    setSelectedGroup([event])
    if (mapObjRef.current && event.lat != null && event.lng != null) {
      mapObjRef.current.panTo(new window.kakao.maps.LatLng(event.lat, event.lng))
    }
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

  // admin 페이지에서 제보를 정리하는 등 내가 아닌 곳에서 상태가 바뀔 수 있어서,
  // 탭으로 돌아올 때마다(백그라운드 갔다 오거나, 폰 화면 껐다 켰을 때) 조용히
  // 한 번 더 받아본다. 상시 폴링은 카포전 이틀짜리 이벤트엔 과함.
  useEffect(() => {
    function handleVisibility() {
      if (document.visibilityState === 'visible') handleRefreshMarkersQuietly()
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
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

      {status === 'ready' && <SearchPanel onSelect={handleSearchSelect} me={me} />}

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
          <p>지금 표시할 행사가 없어요.</p>
          <p className="map-empty-state-hint">다가오는 부스·경기가 등록되면 여기에 표시돼요.</p>
        </div>
      )}

      {status === 'ready' && (
        <div className="map-controls">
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
        </div>
      )}

      <MarkerDetailSheet
        group={selectedGroup}
        onClose={() => setSelectedGroup(null)}
        me={me}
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
