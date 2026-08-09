import { useState } from 'react'
import './App.css'

// ─────────────────────────────────────────────────────────────
// App.jsx — Map-It 프론트엔드의 시작점 컴포넌트
//
// React 처음이라면 딱 이것만 알고 넘어가면 됨:
//   1. 컴포넌트 = "화면 조각을 리턴하는 함수". 아래 App()이 그 예시.
//   2. return( ... ) 안의 HTML처럼 생긴 코드는 JSX라고 부름 — 사실 JS 코드로
//      변환되는 문법 설탕(syntactic sugar)일 뿐, HTML이 아님.
//   3. useState(초기값) → [현재값, 값을바꾸는함수] 를 반환.
//      값을바꾸는함수를 부르면 React가 알아서 화면을 다시 그려줌
//      (지금 데모 프로토타입 HTML에서 하던 것처럼 직접
//      classList.add/remove 안 해도 됨 — 이게 React 쓰는 핵심 이유).
//
// 지금은 뼈대만 있는 상태. Day 6~7에 이 파일이
// S1(입력)·S2(로딩)·S3(지도)·S4(검색)·S5(마커 상세) 화면을 오가는
// 실제 라우팅/상태 관리 코드로 채워질 예정.
// ─────────────────────────────────────────────────────────────

function App() {
  // 예시: 버튼을 누르면 count가 바뀌고, 화면이 자동으로 다시 그려짐.
  // (실제 기능은 아니고, useState가 어떻게 동작하는지 보여주기 위한 샘플)
  const [count, setCount] = useState(0)

  return (
    <div className="app-shell">
      <header className="app-header">
        <span className="brand-dot" />
        <h1>Map-It</h1>
      </header>

      <main className="app-main">
        <p className="status-line">
          Day 1 — 프로젝트 뼈대 세팅 완료. 실제 화면은 Day 6부터 여기 채워집니다.
        </p>

        <button className="demo-btn" onClick={() => setCount((c) => c + 1)}>
          useState 테스트 버튼 (눌러본 횟수: {count})
        </button>
      </main>
    </div>
  )
}

export default App
