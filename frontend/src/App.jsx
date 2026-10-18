import { Suspense, lazy, useState } from 'react'
import './App.css'
import MapView from './components/MapView'

// 로컬 개발용(VITE_ENABLE_INPUT) 전용 화면 — 지연 로드해서 배포 메인 번들(ENABLE_INPUT=false)
// 에 안 들어가게 한다. Lighthouse 성능 피드백(2026-10-18) "안 쓰는 JS 149KiB" 대응.
const InputScreen = lazy(() => import('./components/InputScreen'))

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
      {/* 지도·일정·제보 화면에는 서비스 이름 헤더를 두지 않는다 — 일정·제보는 화면 이름을
          적은 공통 제목 줄(PageHeader)을 쓰고, 지도는 검색창이 맨 위다(2026-10-02).
          여기 헤더는 로컬 개발용 공지 등록(S1) 화면에서만 남아 있다. */}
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
          <Suspense fallback={null}>
            <InputScreen onBack={() => setScreen('map')} onAnalyzed={handleAnalyzed} />
          </Suspense>
        )}
      </main>
    </div>
  )
}

export default App
