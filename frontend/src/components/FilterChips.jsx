// frontend/src/components/FilterChips.jsx
// F21(2026-10-25) 분류 칩 줄 — 지도는 검색창 아래·상단 딱지 줄 위, 일정은
// 이번 주·전체 토글 아래. 지도·일정 둘 다 같은 filterState를 받아 쓴다.
// F25(2026-11-01, Figma 422:69 확정) — 가로 스크롤 끝 흐림 + 직전 위치 복원 +
// 초기화 칩을 여기 한 곳에 추가해서 지도·일정 둘 다 같이 받는다.
import { useEffect, useRef, useState } from 'react'
import { CATEGORY_CHIPS } from '../eventFormat'
import { isFilterActive } from '../filterState'
import { FilterIcon, FoodIcon, RefreshIcon, SearchIcon } from '../icons'

export default function FilterChips({
  filter,
  onToggleCat,
  onToggleFood,
  onOpenSheet,
  onReset,
  showFood,
  onOpenSearch,
}) {
  const anyActive = isFilterActive(filter)
  const rowRef = useRef(null)
  const [fade, setFade] = useState({ start: false, end: false })

  function updateFade() {
    const el = rowRef.current
    if (!el) return
    setFade({
      start: el.scrollLeft > 1,
      end: el.scrollLeft < el.scrollWidth - el.clientWidth - 1,
    })
  }

  // 다시 열었을 때 켜 둔 칩이 보이는 데까지 밀어 둔 채 시작(F25 part1 확정) —
  // 애니메이션 없이, 여러 개면 맨 끝(마지막) 것까지.
  useEffect(() => {
    const el = rowRef.current
    if (!el) return
    const on = el.querySelectorAll('.filter-chip--on')
    if (on.length > 0) on[on.length - 1].scrollIntoView({ inline: 'nearest', block: 'nearest' })
    updateFade()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // PC는 세로 휠을 가로 스크롤로(F25 part1 확정).
  function handleWheel(e) {
    const el = rowRef.current
    if (!el || e.deltaY === 0) return
    el.scrollLeft += e.deltaY
    e.preventDefault()
  }

  // 초기화 칩은 스크롤·가장자리 흐림(mask-image) 밖에 둔다(2026-11-04, 사용자 제보) —
  // sticky로 .filter-chip-row 안에 두면 "그 자리에 고정"은 되지만 부모의 mask-image가
  // 자식까지 같이 가려서 가장자리 흐림 구간에 걸리면 반쯤 잘려 보였다. 아예 스크롤
  // 영역 밖(일반 flex 형제)에 두면 고정도, 안 잘림도 공짜로 해결된다.
  // 검색 버튼(F26, 2026-11-09, 사용자 확정)은 반대로 — "돋보기도 칩 줄과 같이
  // 가로로 밀림"이 명시 스펙이라 스크롤 영역 *안* 맨 앞에 둔다. 초기화 칩만 그
  // 다음 자리에 고정.
  return (
    <div className="filter-chip-bar">
      {anyActive && (
        <button
          type="button"
          className="filter-chip filter-chip--icon filter-chip--reset"
          onClick={onReset}
          aria-label="보기 설정 초기화"
        >
          <RefreshIcon />
        </button>
      )}
      <div
        ref={rowRef}
        className={`filter-chip-row${fade.start ? ' filter-chip-row--fade-start' : ''}${fade.end ? ' filter-chip-row--fade-end' : ''}`}
        onScroll={updateFade}
        onWheel={handleWheel}
      >
        {onOpenSearch && (
          <button
            type="button"
            className="filter-chip filter-chip--search"
            onClick={onOpenSearch}
            aria-label="검색"
          >
            <SearchIcon />
          </button>
        )}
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
    </div>
  )
}
