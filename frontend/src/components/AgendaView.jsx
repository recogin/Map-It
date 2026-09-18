import { formatLocation, isLiveNow, resultLabel } from '../eventFormat'
import { categorize, categoryMeta } from '../categories'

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

function AgendaRow({ event, now, onSelect }) {
  const live = isLiveNow(event, now)
  const result = resultLabel(event)
  const cat = categoryMeta(categorize(event.title))
  const location = formatLocation(event)

  return (
    <button type="button" className="agenda-row" onClick={() => onSelect(event)}>
      <span className={`agenda-row-time${live ? ' agenda-row-time--live' : ''}`}>{event.time_start || ''}</span>
      <span className="agenda-row-body">
        <span className="agenda-row-title-line">
          <span className="agenda-row-title">{event.title.replace(/^\[.*?\]\s*/, '')}</span>
          {live && <span className="agenda-live-badge">LIVE</span>}
          {result && (
            <span className={`result-badge result-badge--md result-badge--${event.result}`}>{result}</span>
          )}
        </span>
        <span className="agenda-row-meta">
          {cat ? cat.label : '기타'}
          {location ? ` · ${location}` : ''}
        </span>
      </span>
    </button>
  )
}

export default function AgendaView({ events, now, onSelect }) {
  const groups = groupByDate(events)

  if (groups.length === 0) {
    return (
      <div className="agenda-empty">
        <p>표시할 일정이 없어요.</p>
      </div>
    )
  }

  return (
    <div className="agenda-list">
      {groups.map(([date, dayEvents]) => (
        <div key={date} className="agenda-date-group">
          <div className="agenda-date-header">{formatDateHeader(date)}</div>
          {dayEvents.map((e) => (
            <AgendaRow key={e.id ?? `${date}-${e.title}`} event={e} now={now} onSelect={onSelect} />
          ))}
        </div>
      ))}
    </div>
  )
}
