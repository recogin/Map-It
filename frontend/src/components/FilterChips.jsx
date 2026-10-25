// frontend/src/components/FilterChips.jsx
// F21(2026-10-25) 분류 칩 줄 — 지도는 검색창 아래·상단 딱지 줄 위, 일정은
// 이번 주·전체 토글 아래. 지도·일정 둘 다 같은 filterState를 받아 쓴다.
import { CATEGORY_CHIPS } from '../eventFormat'
import { isFilterActive } from '../filterState'
import { FilterIcon, FoodIcon } from '../icons'

export default function FilterChips({ filter, onToggleCat, onToggleFood, onOpenSheet, showFood }) {
  const anyActive = isFilterActive(filter)
  return (
    <div className="filter-chip-row">
      <button
        type="button"
        className={`filter-chip filter-chip--icon${anyActive ? ' filter-chip--on' : ''}`}
        onClick={onOpenSheet}
        aria-label="필터 열기"
      >
        <FilterIcon />
      </button>
      {showFood && (
        <button
          type="button"
          className={`filter-chip filter-chip--icon${filter.food ? ' filter-chip--on' : ''}`}
          onClick={onToggleFood}
          aria-label="식사·간식 제공 행사만 보기"
        >
          <FoodIcon />
        </button>
      )}
      <span className="filter-chip-divider" aria-hidden="true" />
      {CATEGORY_CHIPS.map((c) => (
        <button
          key={c.key ?? 'null'}
          type="button"
          className={`filter-chip filter-chip--cat t-badge${filter.cats.includes(c.key) ? ' filter-chip--on' : ''}`}
          onClick={() => onToggleCat(c.key)}
        >
          {c.short}
        </button>
      ))}
    </div>
  )
}
