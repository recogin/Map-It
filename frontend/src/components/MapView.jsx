import { useEffect, useRef, useState } from 'react'
import { getMarkers } from '../api'
import MarkerDetailSheet from './MarkerDetailSheet'
import SearchPanel from './SearchPanel'

const KAKAO_APP_KEY = import.meta.env.VITE_KAKAO_JS_KEY

// maps/kaist/config.yaml의 geo.bbox("36.358,127.348,36.380,127.375") 중심점.
// bbox가 바뀌면 이 값도 같이 맞춰줄 것.
const KAIST_CENTER = { lat: 36.369, lng: 127.3615 }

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

function renderMarkerGroups(map, kakao, groups, onGroupClick) {
  return groups.map((group) => {
    const position = new kakao.maps.LatLng(group[0].lat, group[0].lng)

    if (group.length === 1) {
      const marker = new kakao.maps.Marker({ map, position, title: group[0].title })
      kakao.maps.event.addListener(marker, 'click', () => onGroupClick(group))
      return marker
    }

    // 겹친 행사: 마커 대신 개수를 보여주는 뱃지 핀 하나로 묶는다.
    const el = document.createElement('div')
    el.className = 'cluster-pin'
    el.textContent = String(group.length)
    el.title = `이 위치의 행사 ${group.length}건`
    el.addEventListener('click', () => onGroupClick(group))
    return new kakao.maps.CustomOverlay({
      map,
      position,
      content: el,
      xAnchor: 0.5,
      yAnchor: 0.5,
      zIndex: 5,
      clickable: true,
    })
  })
}

export default function MapView({ onAddClick }) {
  const mapContainerRef = useRef(null)
  const mapObjRef = useRef(null)
  const markerInstancesRef = useRef([])
  const [status, setStatus] = useState('loading') // loading | ready | error | no-key
  const [errorMessage, setErrorMessage] = useState('')
  const [markerCount, setMarkerCount] = useState(0)
  // 한 번에 하나의 위치를 연다. 그 위치에 행사가 1건이면 배열 길이 1, 겹쳐 있으면 N.
  const [selectedGroup, setSelectedGroup] = useState(null)
  // 지도 SDK/초기화는 실패하면 지도 자체를 못 그리니 전체 화면을 막아야 하지만
  // (map-overlay, status==='error'), 마커 목록 fetch는 실패해도 지도는 이미
  // 멀쩡히 떠 있는 상태라 지도를 가리지 않고 토스트로만 알리는 게 맞아서
  // errorMessage/status와는 별도로 관리한다.
  const [markersError, setMarkersError] = useState(null)
  const [markersLoading, setMarkersLoading] = useState(true)

  function loadMarkers(map, kakao) {
    setMarkersError(null)
    setMarkersLoading(true)
    getMarkers()
      .then((events) => {
        markerInstancesRef.current.forEach((m) => m.setMap(null))
        const groups = groupEventsByLocation(events)
        markerInstancesRef.current = renderMarkerGroups(map, kakao, groups, setSelectedGroup)
        setMarkerCount(events.filter((e) => e.lat != null && e.lng != null).length)
      })
      .catch((err) => setMarkersError(err.message))
      .finally(() => setMarkersLoading(false))
  }

  function handleRetryMarkers() {
    if (mapObjRef.current) loadMarkers(mapObjRef.current, window.kakao)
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
          center: new kakao.maps.LatLng(KAIST_CENTER.lat, KAIST_CENTER.lng),
          level: 4,
        })
        mapObjRef.current = map
        setStatus('ready')
        loadMarkers(map, kakao)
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

  return (
    <div className="map-view">
      <div ref={mapContainerRef} className="map-container" />

      {status === 'ready' && <SearchPanel onSelect={handleSearchSelect} />}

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
        <div className="map-status-badge">{markerCount}개 행사 표시 중</div>
      )}

      {status === 'ready' && markersError && (
        <div className="map-toast">
          <span>마커를 불러오지 못했어요.</span>
          <button type="button" onClick={handleRetryMarkers}>
            다시 시도
          </button>
        </div>
      )}

      {status === 'ready' && !markersLoading && !markersError && markerCount === 0 && (
        <div className="map-empty-state">
          <p>지금 표시할 행사가 없어요.</p>
          <p className="map-empty-state-hint">
            다가오는 행사가 등록되면 여기에 표시돼요.
            <br />
            "+ 공지 등록"으로 직접 추가할 수도 있어요.
          </p>
        </div>
      )}

      {onAddClick && (
        <button className="map-fab" type="button" onClick={onAddClick}>
          + 공지 등록
        </button>
      )}

      <MarkerDetailSheet group={selectedGroup} onClose={() => setSelectedGroup(null)} />
    </div>
  )
}
