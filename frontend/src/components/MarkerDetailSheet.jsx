import { useEffect, useState } from 'react'
import { formatDateRange, formatTimeRange, formatLocation, kakaoDirectionsUrl } from '../eventFormat'

// S5 — 지도 마커를 클릭했을 때 뜨는 하단 상세 시트.
// group: 그 위치의 행사 배열. 1건이면 바로 상세, 2건 이상이면 목록 → 선택 → 상세.
export default function MarkerDetailSheet({ group, onClose }) {
  const [subIndex, setSubIndex] = useState(null)

  // 다른 위치를 열면 목록 화면으로 리셋한다.
  useEffect(() => {
    setSubIndex(null)
  }, [group])

  if (!group || group.length === 0) return null

  const showList = group.length > 1 && subIndex == null
  const event = group.length === 1 ? group[0] : subIndex != null ? group[subIndex] : null

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <button className="sheet-close" type="button" onClick={onClose} aria-label="닫기">
          ✕
        </button>

        {showList ? (
          <SheetList group={group} onPick={setSubIndex} />
        ) : (
          <SheetDetail
            event={event}
            onBack={group.length > 1 ? () => setSubIndex(null) : null}
          />
        )}
      </div>
    </div>
  )
}

function SheetList({ group, onPick }) {
  const place = formatLocation(group[0])
  return (
    <>
      <p className="sheet-group-header">
        이 위치의 행사 {group.length}건{place ? ` · ${place}` : ''}
      </p>
      <ul className="sheet-group-list">
        {group.map((e, i) => {
          const time = formatTimeRange(e)
          return (
            <li key={e.id ?? i}>
              <button className="sheet-group-item" type="button" onClick={() => onPick(i)}>
                <span className="sheet-group-item-title">{e.title}</span>
                <span className="sheet-group-item-meta">
                  {formatDateRange(e)}
                  {time ? ` · ${time}` : ''}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function SheetDetail({ event, onBack }) {
  const dateRange = formatDateRange(event)
  const timeRange = formatTimeRange(event)
  const location = formatLocation(event)
  const directionsUrl = kakaoDirectionsUrl(event)

  return (
    <>
      {onBack && (
        <button className="sheet-back" type="button" onClick={onBack}>
          ← 목록
        </button>
      )}

      {event.location_changed && <span className="sheet-badge">⚠ 장소변경</span>}

      <h2 className="sheet-title">{event.title}</h2>

      <dl className="sheet-info">
        {location && (
          <div className="sheet-info-row">
            <dt>장소</dt>
            <dd>{location}</dd>
          </div>
        )}
        <div className="sheet-info-row">
          <dt>일시</dt>
          <dd>
            {dateRange}
            {timeRange ? ` · ${timeRange}` : ''}
          </dd>
        </div>
        {event.summary && (
          <div className="sheet-info-row">
            <dt>내용</dt>
            <dd>{event.summary}</dd>
          </div>
        )}
      </dl>

      {directionsUrl && (
        <a
          className="sheet-directions-btn"
          href={directionsUrl}
          target="_blank"
          rel="noreferrer"
        >
          길찾기
        </a>
      )}
    </>
  )
}
