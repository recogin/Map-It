import { formatLocation, isLiveNow } from '../eventFormat'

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
  const location = formatLocation(event)

  return (
    <button type="button" className="agenda-row" onClick={() => onSelect(event)}>
      <span className={`agenda-row-time${live ? ' agenda-row-time--live' : ''}`}>{event.time_start || ''}</span>
      <span className="agenda-row-body">
        <span className="agenda-row-title-line">
          <span className="agenda-row-title">{event.title.replace(/^\[.*?\]\s*/, '')}</span>
          {live && <span className="agenda-live-badge">LIVE</span>}
        </span>
        {location && <span className="agenda-row-meta">{location}</span>}
      </span>
    </button>
  )
}

// 일정 로딩/실패 상태 — 지도 핀과 같은 GET /markers 호출을 공유하므로
// MapView의 markersLoading/실패 여부를 그대로 받는다(2026-10-01, Figma
// "04 일정 상태" 반영 — 전엔 빈 상태 하나로만 뭉쳐 있었음).
export default function AgendaView({ events, now, onSelect, loading, error, onRetry }) {
  if (loading) {
    return (
      <div className="agenda-loading">
        <div className="spinner" />
        <p>일정을 불러오고 있어요</p>
      </div>
    )
  }

  if (error) {
    return (
      <div className="agenda-empty">
        <span className="agenda-empty-icon" aria-hidden="true">
          !
        </span>
        <p className="agenda-empty-title">일정을 불러오지 못했어요</p>
        <p className="agenda-empty-hint">인터넷 연결을 확인해 주세요. 다시 시도하면 일정을 새로 불러와요.</p>
        <button type="button" className="agenda-empty-action" onClick={onRetry}>
          다시 시도
        </button>
      </div>
    )
  }

  const groups = groupByDate(events)

  if (groups.length === 0) {
    return (
      <div className="agenda-empty">
        <span className="agenda-empty-icon" aria-hidden="true">
          📅
        </span>
        <p className="agenda-empty-title">등록된 일정이 없어요</p>
        <p className="agenda-empty-hint">지도에서 행사와 장소를 확인해 보세요.</p>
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
