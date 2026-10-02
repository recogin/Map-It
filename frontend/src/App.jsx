import { useState } from 'react'
import './App.css'
import MapView from './components/MapView'
import InputScreen from './components/InputScreen'

// 첫 화면은 S3(지도) — 프리페치된 마커가 이미 깔린 상태로 시작한다.
// S1(입력)은 지도 위 "+ 공지 등록" 버튼으로 들어가는 보조 화면.
//
// 카포전 배포판에는 POST /analyze 가 없어서(Worker 미구현) 입력 화면을 숨긴다.
// 로컬 개발에서 쓰려면 frontend/.env 에 VITE_ENABLE_INPUT=true.
const ENABLE_INPUT = import.meta.env.VITE_ENABLE_INPUT === 'true'

function App() {
  const [screen, setScreen] = useState('map') // 'map' | 'input'
  // 새 마커가 저장된 뒤 지도로 돌아오면 MapView를 강제로 다시 마운트해서
  // GET /markers를 다시 호출하게 만든다 (마운트 시에만 fetch하는 구조라서).
  const [mapKey, setMapKey] = useState(0)

  function handleAnalyzed() {
    setMapKey((k) => k + 1)
    setScreen('map')
  }

  return (
    <div className="app-shell">
      {/* Figma 모바일 화면에서 "Map-It" 헤더는 일정 화면에만 있다(지도·제보는 헤더 없이
          화면 전체 사용) — 일정 화면의 헤더는 MapView의 agenda-panel 안에서 그린다.
          여기 헤더는 Figma 시안이 없는 공지 등록(S1) 화면에서만 유지(2026-10-02). */}
      {screen === 'input' && (
        <header className="app-header">
          <span className="brand-dot" />
          <h1>Map-It</h1>
        </header>
      )}

      <main className="app-main">
        {screen === 'map' ? (
          <MapView key={mapKey} onAddClick={ENABLE_INPUT ? () => setScreen('input') : undefined} />
        ) : (
          <InputScreen onBack={() => setScreen('map')} onAnalyzed={handleAnalyzed} />
        )}
      </main>
    </div>
  )
}

export default App
