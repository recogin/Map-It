import { ChevronLeftIcon } from '../icons'

// 지도를 뺀 모든 화면(일정·제보) 맨 위의 제목 줄. 지금 어느 화면인지를 탭 이름과 같은
// 말로 보여 주고, 한 단계 들어간 화면에서는 뒤로 가기가 붙는다. 지도 화면은 제목 줄 없이
// 검색창이 그 자리를 쓴다 — 서비스 이름("Map-It")은 어느 화면에도 넣지 않는다(2026-10-02).
export default function PageHeader({ title, onBack, backLabel = '뒤로' }) {
  return (
    <header className="page-header">
      {onBack && (
        <button type="button" className="page-header-back" onClick={onBack} aria-label={backLabel}>
          <ChevronLeftIcon />
        </button>
      )}
      <h2 className="page-header-title t-title">{title}</h2>
    </header>
  )
}
