import { formatDateRange, formatTimeRange, formatLocation, kakaoDirectionsUrl } from '../eventFormat'

// S5 — 지도 마커를 클릭했을 때 뜨는 하단 상세 시트.
export default function MarkerDetailSheet({ event, onClose }) {
  if (!event) return null

  const dateRange = formatDateRange(event)
  const timeRange = formatTimeRange(event)
  const location = formatLocation(event)
  const directionsUrl = kakaoDirectionsUrl(event)

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <button className="sheet-close" type="button" onClick={onClose} aria-label="닫기">
          ✕
        </button>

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
      </div>
    </div>
  )
}
