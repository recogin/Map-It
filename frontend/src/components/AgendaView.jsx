import { useState } from 'react'
import {
  formatLocation,
  isLiveNow,
  isEventThisWeek,
  isEventEnded,
  summarySubtitle,
  categoryLongLabel,
  hasFood,
  foodLabel,
} from '../eventFormat'
import { matchesFilter, isFilterActive, readAgendaScope, writeAgendaScope } from '../filterState'
import { CalendarDaysIcon, CircleAlertIcon, SpinnerArcIcon } from '../icons'
import FilterChips from './FilterChips'

// S? — "전체 일정 한눈에 보기" 아젠다/타임테이블 뷰. 지도 탭 옆에서 전체 마커를
// 시간순으로 보여준다(2026-09-16, 백엔드 제안 기능). GET /markers가 이미
// date_start, time_start 순으로 정렬해서 내려주지만, 방어적으로 한 번 더 정렬한다.
// Figma "12 일정(아젠다) 뷰" / "13 일정(아젠다) 뷰 — PC" 컨펌 반영.
function groupByDate(events) {
  const sorted = [...events].sort((a, b) => {
    const ka = `${a.date_start}T${a.time_start || '99:99'}`
    const kb = `${b.date_start}T${b.time_start || '99:99'}`
    return ka < kb ? -1 : ka > kb ? 1 : 0
  })
  const groups = new Map()
  for (const e of sorted) {
    if (!groups.has(e.date_start)) groups.set(e.date_start, [])
    groups.get(e.date_start).push(e)
  }
  return [...groups.entries()]
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

function formatDateHeader(dateStr) {
  const d = new Date(`${dateStr}T00:00:00`)
  if (Number.isNaN(d.getTime())) return dateStr
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`
}

// 오늘·내일은 날짜를 계산하지 않아도 바로 알 수 있게 말로 붙인다.
function relativeDay(dateStr, now) {
  const d = new Date(`${dateStr}T00:00:00`)
  if (Number.isNaN(d.getTime())) return null
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const diff = Math.round((d - today) / 86400000)
  return diff === 0 ? '오늘' : diff === 1 ? '내일' : null
}

// ended: 지난 행사 섹션(F10)의 줄이면 true — 흐리게 + "종료됨" 배지, LIVE 판정은 안 함.
function AgendaRow({ event, now, onSelect, ended }) {
  const live = !ended && isLiveNow(event, now)
  const location = formatLocation(event)
  // F9 — 제목 아래 부제 한 줄(summary 첫 줄, 표기 뺌). 세미나는 연사, 행사는 한 줄
  // 개요가 보여서 제목만으론 고르기 어려운 영어 세미나도 고를 수 있다.
  const subtitle = event.summary ? summarySubtitle(event.summary) : ''
  // F21(2026-10-25) — 줄마다 분류 딱지 + 식사·간식 딱지(상세와 같은 배지 재사용).
  const categoryLabel = categoryLongLabel(event.category)
  const food = hasFood(event)

  return (
    <button
      type="button"
      className={`agenda-row${ended ? ' agenda-row--ended' : ''}`}
      onClick={() => onSelect(event)}
    >
      <span className={`agenda-row-time${live ? ' agenda-row-time--live' : ''}`}>{event.time_start || ''}</span>
      <span className="agenda-row-body">
        <span className="agenda-row-title-line">
          <span className="agenda-row-title">{event.title}</span>
          {live && <span className="agenda-live-badge">LIVE</span>}
          {ended && <span className="badge badge--ended t-badge">종료</span>}
        </span>
        {(categoryLabel || food) && (
          <span className="agenda-row-badges">
            {categoryLabel && <span className="badge badge--category t-badge">{categoryLabel}</span>}
            {food && <span className="badge badge--food t-badge">🍽 {foodLabel(event)}</span>}
          </span>
        )}
        {subtitle && <span className="agenda-row-subtitle t-caption">{subtitle}</span>}
        {location && <span className="agenda-row-meta">{location}</span>}
      </span>
      {/* 누르면 지도에서 상세가 열린다는 표시 — 겹침 목록과 같은 화살표 */}
      <span className="agenda-row-chevron" aria-hidden="true">
        ›
      </span>
    </button>
  )
}

// 날짜별 묶음 렌더 — 다가오는 일정 목록과 지난 행사 섹션이 같은 모양을 쓴다.
function DateGroups({ groups, now, onSelect, ended }) {
  return groups.map(([date, dayEvents]) => (
    <div key={date} className="agenda-date-group">
      <div className={`agenda-date-header${!ended && relativeDay(date, now) === '오늘' ? ' agenda-date-header--today' : ''}`}>
        {!ended && relativeDay(date, now) ? `${relativeDay(date, now)} · ` : ''}
        {formatDateHeader(date)}
      </div>
      {dayEvents.map((e) => (
        <AgendaRow key={e.id ?? `${date}-${e.title}`} event={e} now={now} onSelect={onSelect} ended={ended} />
      ))}
    </div>
  ))
}

// "이번 주"(오늘부터 6일 뒤까지) / "전체" — 포털 대신 습관적으로 훑어보는 용도라
// 기본은 "이번 주"로 좁혀서 보여준다(F8, 2026-10-10 사용자 결정).
const SCOPES = [
  { key: 'week', label: '이번 주' },
  { key: 'all', label: '전체' },
]

function ScopeToggle({ scope, onChange }) {
  return (
    <div className="agenda-scope-toggle" role="tablist" aria-label="보이는 범위">
      {SCOPES.map((s) => (
        <button
          key={s.key}
          type="button"
          role="tab"
          aria-selected={scope === s.key}
          className={`agenda-scope-btn${scope === s.key ? ' agenda-scope-btn--active' : ''}`}
          onClick={() => onChange(s.key)}
        >
          {s.label}
        </button>
      ))}
    </div>
  )
}

// 로딩 뼈대 — Figma "일정 로딩"(226:12772)의 순서·너비 그대로.
// d=날짜 줄(위아래 여백), r=일정 줄(제목 너비, 장소 너비).
const SKELETON = [
  { d: 12 },
  { r: [195, 230] },
  { r: [120, 185] },
  { d: 16 },
  { r: [120, 185] },
  { r: [195, 230] },
  { r: [120, 185] },
  { r: [195, 230] },
]

// 일정 로딩/없음/실패 상태 — 지도 핀과 같은 GET /markers 호출을 공유하므로
// MapView의 markersLoading/실패 여부를 그대로 받는다. 화면은 Figma Screens
// "04 일정 상태"(로딩 226:12762, 없음 226:12824, 실패 226:12857) 기준(2026-10-02).
export default function AgendaView({
  events,
  now,
  onSelect,
  loading,
  error,
  onRetry,
  onGoMap,
  filter,
  onToggleCat,
  onToggleFood,
  onOpenFilterSheet,
  onResetFilter,
  showFood,
}) {
  // 직전 범위 기억(F25 part3, 2026-11-01 확정) — 기본은 그대로 "이번 주".
  const [scope, setScopeState] = useState(readAgendaScope)
  function setScope(next) {
    setScopeState(next)
    writeAgendaScope(next)
  }

  if (loading) {
    return (
      <div className="agenda-loading" role="status">
        <div className="agenda-loading-status">
          <span className="agenda-loading-spinner">
            <SpinnerArcIcon />
          </span>
          <span className="t-caption">일정을 불러오고 있어요</span>
        </div>
        <div aria-hidden="true">
          {SKELETON.map((item, i) =>
            item.d ? (
              <div key={i} className="agenda-skel-date" style={{ padding: `${item.d}px var(--spacing-2xl)` }}>
                <span className="agenda-skel" style={{ width: 108, height: 15 }} />
              </div>
            ) : (
              <div key={i} className="agenda-skel-row">
                <span className="agenda-skel" style={{ width: 44, height: 13 }} />
                <span className="agenda-skel-body">
                  <span className="agenda-skel" style={{ width: item.r[0], height: 14 }} />
                  <span className="agenda-skel" style={{ width: item.r[1], height: 12 }} />
                </span>
              </div>
            ),
          )}
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="agenda-state">
        <div className="agenda-state-box" role="alert">
          <span className="agenda-state-icon">
            <CircleAlertIcon />
          </span>
          <p className="t-heading agenda-state-title">일정을 불러오지 못했어요</p>
          <p className="t-caption agenda-state-desc">
            인터넷 연결을 확인해 주세요.
            <br />
            다시 시도하면 일정을 새로 불러와요.
          </p>
          <button type="button" className="btn btn--primary btn--hug t-button" onClick={onRetry}>
            다시 시도
          </button>
        </div>
      </div>
    )
  }

  // 등록된 일정 자체가 하나도 없음 — 범위 토글을 보여줄 의미가 없어 그대로 둔다.
  if (events.length === 0) {
    return (
      <div className="agenda-state">
        <div className="agenda-state-box">
          <span className="agenda-state-icon">
            <CalendarDaysIcon />
          </span>
          <p className="t-heading agenda-state-title">등록된 일정이 없어요</p>
          <p className="t-caption agenda-state-desc">
            등록된 일정이 아직 없어요.
            <br />
            지도에서 행사와 장소를 확인해 보세요.
          </p>
          <button type="button" className="btn btn--primary btn--hug t-button" onClick={onGoMap}>
            지도에서 보기
          </button>
        </div>
      </div>
    )
  }

  // F10(2026-10-15, 7주차 피드백) — 끝난 행사는 지도 핀·건수 딱지에서는 F7대로 빠지지만,
  // 일정 탭에서는 맨 아래 "지난 행사" 섹션으로 다시 보여준다(일정 탭만 뒤집은 결정).
  // GET /markers가 끝난 지 3일 이내만 내려주므로 범위가 크지 않다 — "이번 주"/"전체"
  // 토글과 무관하게 항상 보여준다.
  const upcoming = events.filter((e) => !isEventEnded(e, now))
  const past = events.filter((e) => isEventEnded(e, now))
  const scopedUpcoming = scope === 'week' ? upcoming.filter((e) => isEventThisWeek(e, now)) : upcoming
  // F21(2026-10-25) — 지도와 같은 필터를 적용. 숨긴 건수는 범위(이번 주/전체) 안에서만 센다.
  const visibleUpcoming = scopedUpcoming.filter((e) => matchesFilter(e, filter))
  const hiddenCount = scopedUpcoming.length - visibleUpcoming.length
  const groups = groupByDate(visibleUpcoming)
  // 최근에 끝난 것이 위로 오게 — groupByDate는 날짜 오름차순이라 뒤집는다.
  const pastGroups = [...groupByDate(past.filter((e) => matchesFilter(e, filter)))].reverse()

  return (
    <div className="agenda-list">
      <ScopeToggle scope={scope} onChange={setScope} />
      <FilterChips
        filter={filter}
        onToggleCat={onToggleCat}
        onToggleFood={onToggleFood}
        onOpenSheet={onOpenFilterSheet}
        onReset={onResetFilter}
        showFood={showFood}
      />
      {groups.length === 0 ? (
        <div className="agenda-week-empty">
          <div className="agenda-state-box">
            <span className="agenda-state-icon">
              <CalendarDaysIcon />
            </span>
            <p className="t-heading agenda-state-title">
              {scope === 'week' ? '이번 주엔 일정이 없어요' : '앞으로 예정된 일정이 없어요'}
            </p>
            {scope === 'week' && (
              <>
                <p className="t-caption agenda-state-desc">다음 주 이후 일정은 "전체"에서 볼 수 있어요.</p>
                <button type="button" className="btn btn--primary btn--hug t-button" onClick={() => setScope('all')}>
                  전체 보기
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <DateGroups groups={groups} now={now} onSelect={onSelect} />
      )}
      {pastGroups.length > 0 && (
        <div className="agenda-past-section">
          <div className="agenda-past-heading">지난 행사</div>
          <DateGroups groups={pastGroups} now={now} onSelect={onSelect} ended />
        </div>
      )}
      {isFilterActive(filter) && (
        <div className="agenda-filter-footer t-caption">
          관심 분류만 보는 중 · 숨긴 행사 {hiddenCount}건
          <button type="button" className="agenda-filter-footer-reset" onClick={onResetFilter}>
            모두 보기
          </button>
        </div>
      )}
    </div>
  )
}
