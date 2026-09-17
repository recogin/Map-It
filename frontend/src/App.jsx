import { useState } from 'react'
import './App.css'
import MapView from './components/MapView'
import InputScreen from './components/InputScreen'
import SurveyPage from './components/SurveyPage'

// 첫 화면은 S3(지도) — 프리페치된 마커가 이미 깔린 상태로 시작한다.
// S1(입력)은 지도 위 "+ 공지 등록" 버튼으로 들어가는 보조 화면.
//
// 카포전 배포판에는 POST /analyze 가 없어서(Worker 미구현) 입력 화면을 숨긴다.
// 로컬 개발에서 쓰려면 frontend/.env 에 VITE_ENABLE_INPUT=true.
const ENABLE_INPUT = import.meta.env.VITE_ENABLE_INPUT === 'true'

// /survey — SUS 현장 설문(2026-09-17, 카포전 전날 급요청). react-router 없이
// pathname만 보고 분기 — 지도 앱과 완전히 분리된 별도 경로라 이 정도로 충분하다.
// Worker의 assets "single-page-application" 폴백이 /survey도 index.html로
// 넘겨주므로, 여기서 pathname을 보고 걸러내면 된다.
const isSurveyRoute = window.location.pathname.startsWith('/survey')

function App() {
  const [screen, setScreen] = useState('map') // 'map' | 'input'
  // 새 마커가 저장된 뒤 지도로 돌아오면 MapView를 강제로 다시 마운트해서
  // GET /markers를 다시 호출하게 만든다 (마운트 시에만 fetch하는 구조라서).
  const [mapKey, setMapKey] = useState(0)

  function handleAnalyzed() {
    setMapKey((k) => k + 1)
    setScreen('map')
  }

  if (isSurveyRoute) return <SurveyPage />

  return (
    <div className="app-shell">
      <header className="app-header">
        <span className="brand-dot" />
        <h1>Map-It</h1>
      </header>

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
