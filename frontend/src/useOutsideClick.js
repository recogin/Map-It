import { useEffect } from 'react'

// PC에서는 마커 상세 시트/일정 패널이 배경 딤 없이 지도 위에 떠서(지도를 계속
// 조작할 수 있게 하려는 의도였음) 모바일의 sheet-backdrop onClick 방식이 안
// 먹힌다 — 배경(pointer-events:none)이라 클릭이 애초에 안 잡힘. 그래서 패널
// 바깥 클릭 시 닫히는 걸 document 레벨에서 별도로 감지한다. 모바일은 기존
// backdrop 방식으로 이미 잘 되고 있어서 PC 브레이크포인트(App.css와 동일
// 860px)에서만 켠다(2026-09-16, 사용자 버그 리포트).
export function useOutsideClick(ref, onOutside, enabled) {
  useEffect(() => {
    if (!enabled) return

    function handleMouseDown(e) {
      if (window.innerWidth < 860) return
      if (ref.current && !ref.current.contains(e.target)) onOutside()
    }

    document.addEventListener('mousedown', handleMouseDown)
    return () => document.removeEventListener('mousedown', handleMouseDown)
  }, [ref, onOutside, enabled])
}
