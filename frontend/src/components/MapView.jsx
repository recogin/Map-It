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

function renderMarkers(map, kakao, events, onMarkerClick) {
  events
    .filter((e) => e.lat != null && e.lng != null)
    .forEach((e) => {
      const marker = new kakao.maps.Marker({
        map,
        position: new kakao.maps.LatLng(e.lat, e.lng),
        title: e.title,
      })
      kakao.maps.event.addListener(marker, 'click', () => onMarkerClick(e))
    })
}

export default function MapView({ onAddClick }) {
  const mapContainerRef = useRef(null)
  const mapObjRef = useRef(null)
  const [status, setStatus] = useState('loading') // loading | ready | error | no-key
  const [errorMessage, setErrorMessage] = useState('')
  const [markerCount, setMarkerCount] = useState(0)
  const [selectedEvent, setSelectedEvent] = useState(null)

  useEffect(() => {
    if (!KAKAO_APP_KEY) {
      setStatus('no-key')
      return
    }

    let cancelled = false

    loadKakaoSdk(KAKAO_APP_KEY)
      .then((kakao) => {
        if (cancelled || !mapContainerRef.current) return null
        const map = new kakao.maps.Map(mapContainerRef.current, {
          center: new kakao.maps.LatLng(KAIST_CENTER.lat, KAIST_CENTER.lng),
          level: 4,
        })
        mapObjRef.current = map
        return getMarkers().then((events) => ({ map, kakao, events }))
      })
      .then((result) => {
        if (cancelled || !result) return
        renderMarkers(result.map, result.kakao, result.events, setSelectedEvent)
        setMarkerCount(result.events.length)
        setStatus('ready')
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
    setSelectedEvent(event)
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

      {status === 'ready' && (
        <div className="map-status-badge">{markerCount}개 행사 표시 중</div>
      )}

      <button className="map-fab" type="button" onClick={onAddClick}>
        + 공지 등록
      </button>

      <MarkerDetailSheet event={selectedEvent} onClose={() => setSelectedEvent(null)} />
    </div>
  )
}
