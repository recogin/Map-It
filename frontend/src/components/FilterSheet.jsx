// frontend/src/components/FilterSheet.jsx
// F21(2026-10-25) "보고 싶은 행사" 바텀시트 — 분류 칩(짧은 이름 + 건수), 공사·통제
// 구간 보기 스위치, 모두 보기(초기화)/완료. Figma Screens 375:1219 S3.
import { CATEGORY_CHIPS } from '../eventFormat'

export default function FilterSheet({ filter, counts, onToggleCat, onToggleZones, onReset, onDone }) {
  return (
    <div className="sheet-backdrop" onClick={onDone}>
      <div className="sheet filter-sheet" role="dialog" aria-label="보고 싶은 행사" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grabber" aria-hidden="true">
          <span />
        </div>
        <h2 className="t-title filter-sheet-title">보고 싶은 행사</h2>
        <p className="t-body-sm filter-sheet-desc">
          고른 분류만 지도와 일정에 보여요. 이 기기에 저장돼 다음에 열어도 그대로예요. 아무것도 안 고르면 전부 보여요.
        </p>
        <div className="filter-sheet-cats">
          {CATEGORY_CHIPS.map((c) => (
            <button
              key={c.key ?? 'null'}
              type="button"
              className={`filter-chip filter-chip--cat t-badge${filter.cats.includes(c.key) ? ' filter-chip--on' : ''}`}
              onClick={() => onToggleCat(c.key)}
            >
              {c.short} {counts[c.key ?? 'null'] ?? 0}
            </button>
          ))}
        </div>
        <hr className="filter-sheet-divider" />
        <label className="filter-sheet-row">
          <span className="filter-sheet-row-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 28 28">
              <path d="M5 22L14 10L23 6" stroke="var(--color-zone)" strokeWidth="3" strokeLinecap="round" fill="none" />
            </svg>
          </span>
          <span className="filter-sheet-row-text">
            <span className="t-body">공사·통제 구간 보기</span>
            <span className="t-caption">길이 막힌 곳은 행사가 아니라서 분류와 따로 켜고 꺼요.</span>
          </span>
          <input
            type="checkbox"
            className="switch"
            checked={filter.zones}
            onChange={(e) => onToggleZones(e.target.checked)}
          />
        </label>
        <div className="filter-sheet-actions">
          <button type="button" className="btn btn--secondary t-button" onClick={onReset}>
            모두 보기
          </button>
          <button type="button" className="btn btn--primary t-button" onClick={onDone}>
            완료
          </button>
        </div>
      </div>
    </div>
  )
}
