import { CATEGORIES } from '../categories'

// 지도 상단 종목 필터 — 가로 스크롤 한 줄. active=null이면 "전체".
// 다음 칩이 화면 끝에서 살짝 잘려 보이는 게 오히려 "옆으로 더 있다"는 힌트라
// 일부러 전부 다 보이게 만들지 않는다(Figma Screens 07 참고).
export default function FilterChips({ active, onChange }) {
  return (
    <div className="filter-chips">
      <button
        type="button"
        className={`filter-chip${active === null ? ' is-active' : ''}`}
        onClick={() => onChange(null)}
      >
        <span className="filter-chip-icon filter-chip-icon--all" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </span>
        전체
      </button>
      {CATEGORIES.map((cat) => (
        <button
          key={cat.key}
          type="button"
          className={`filter-chip${active === cat.key ? ' is-active' : ''}`}
          onClick={() => onChange(active === cat.key ? null : cat.key)}
        >
          <span className="filter-chip-icon" aria-hidden="true">
            {cat.emoji}
          </span>
          {cat.label}
        </button>
      ))}
    </div>
  )
}
