import { useState } from 'react'
import './App.css'
import MapView from './components/MapView'
import InputScreen from './components/InputScreen'

// 첫 화면은 S3(지도) — 프리페치된 마커가 이미 깔린 상태로 시작한다.
// S1(입력)은 지도 위 "+ 공지 등록" 버튼으로 들어가는 보조 화면.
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
      <header className="app-header">
        <span className="brand-dot" />
        <h1>Map-It</h1>
      </header>

      <main className="app-main">
        {screen === 'map' ? (
          <MapView key={mapKey} onAddClick={() => setScreen('input')} />
        ) : (
          <InputScreen onBack={() => setScreen('map')} onAnalyzed={handleAnalyzed} />
        )}
      </main>
    </div>
  )
}

export default App
