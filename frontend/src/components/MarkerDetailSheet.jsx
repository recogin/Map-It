import { useEffect, useRef, useState } from 'react'
import {
  formatDateRange,
  formatTimeRange,
  formatLocation,
  kakaoDirectionsUrl,
  sourceLinkLabel,
  isLiveNow,
  hasEnded,
  resultLabel,
} from '../eventFormat'
import { distanceTo, formatDistance } from '../geo'
import { reportMarker } from '../api'
import { categorize, categoryMeta } from '../categories'
import { venuePhoto } from '../venuePhotos'
import { useOutsideClick } from '../useOutsideClick'

const reportKey = (id, kind) => `mapit:reported:${id}:${kind}`

function reportedLocally(id, kind) {
  try {
    return localStorage.getItem(reportKey(id, kind)) === '1'
  } catch {
    return false
  }
}

function markReportedLocally(id, kind) {
  try {
    localStorage.setItem(reportKey(id, kind), '1')
  } catch {
    // localStorage 막힌 환경(프라이빗 모드 등) — 중복 방지만 못 할 뿐 기능은 그대로 동작
  }
}

function clearReportedLocally(id, kind) {
  try {
    localStorage.removeItem(reportKey(id, kind))
  } catch {
    // no-op
  }
}

// S5 — 지도 마커를 클릭했을 때 뜨는 하단 상세 시트.
// group: 그 위치의 행사 배열. 1건이면 바로 상세, 2건 이상이면 목록 → 선택 → 상세.
//
// me: 내 위치({lat,lng} | null) — 거리 표시(§2-4)에 사용.
// endedThreshold: 종료 제보 몇 건부터 "종료됨" 회색 처리로 볼지(VITE_ENDED_THRESHOLD).
// onReportSuccess/onReportError: 제보 결과 토스트를 부모(MapView)에 위임.
// onRefreshMarkers: 제보 성공 후 지도 핀 색(회색 전환 등)을 조용히 갱신.
export default function MarkerDetailSheet({
  group,
  onClose,
  me,
  now,
  endedThreshold = 2,
  onReportSuccess,
  onReportError,
  onRefreshMarkers,
}) {
  const [subIndex, setSubIndex] = useState(null)
  const sheetRef = useRef(null)
  // PC는 배경 딤 없이 지도 위에 떠서(계속 조작 가능하게) backdrop onClick이 안
  // 먹는다 — 바깥 클릭 시 닫히게 별도로 감지(§useOutsideClick, 2026-09-16).
  useOutsideClick(sheetRef, onClose, Boolean(group && group.length > 0))

  // 다른 위치를 열면 목록 화면으로 리셋한다.
  useEffect(() => {
    setSubIndex(null)
  }, [group])

  if (!group || group.length === 0) return null

  const showList = group.length > 1 && subIndex == null
  const event = group.length === 1 ? group[0] : subIndex != null ? group[subIndex] : null

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div ref={sheetRef} className="sheet" onClick={(e) => e.stopPropagation()}>
        <button className="sheet-close" type="button" onClick={onClose} aria-label="닫기">
          ✕
        </button>

        {showList ? (
          <SheetList group={group} me={me} now={now} endedThreshold={endedThreshold} onPick={setSubIndex} />
        ) : (
          <SheetDetail
            key={event.id ?? event.title}
            event={event}
            me={me}
            now={now}
            endedThreshold={endedThreshold}
            onBack={group.length > 1 ? () => setSubIndex(null) : null}
            onReportSuccess={onReportSuccess}
            onReportError={onReportError}
            onRefreshMarkers={onRefreshMarkers}
          />
        )}
      </div>
    </div>
  )
}

function SheetList({ group, me, now, endedThreshold, onPick }) {
  const place = formatLocation(group[0])
  return (
    <>
      <p className="sheet-group-header">
        이 위치의 행사 {group.length}건{place ? ` · ${place}` : ''}
      </p>
      <ul className="sheet-group-list">
        {group.map((e, i) => {
          const time = formatTimeRange(e)
          const ended = (e.ended_reports || 0) >= endedThreshold
          const live = isLiveNow(e, now)
          const result = resultLabel(e)
          const dist = formatDistance(distanceTo(me, e))
          const cat = categoryMeta(categorize(e.title))
          return (
            <li key={e.id ?? i}>
              <button className="sheet-group-item" type="button" onClick={() => onPick(i)}>
                <span className="sheet-group-item-title">
                  {e.title}
                  {live && <span className="sheet-badge sheet-badge--live sheet-badge--inline">LIVE</span>}
                  {ended && <span className="sheet-badge sheet-badge--ended sheet-badge--inline">종료됨</span>}
                  {result && (
                    <span className={`result-badge result-badge--sm result-badge--${e.result}`}>{result}</span>
                  )}
                </span>
                {cat && (
                  <span className="sheet-item-tag">
                    <span className="sheet-item-tag-icon" aria-hidden="true">
                      {cat.emoji}
                    </span>
                    {cat.label}
                  </span>
                )}
                <span className="sheet-group-item-meta">
                  {formatDateRange(e)}
                  {time ? ` · ${time}` : ''}
                  {dist ? ` · ${dist}` : ''}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function SheetDetail({ event, me, now, endedThreshold, onBack, onReportSuccess, onReportError, onRefreshMarkers }) {
  // 제보 성공 시 배지·버튼 상태를 즉시 반영하기 위한 로컬 사본(낙관적 업데이트).
  // 서버 재조회 없이도 같은 시트를 계속 보고 있는 동안 상태가 맞게 보인다.
  const [localEvent, setLocalEvent] = useState(event)
  const [reporting, setReporting] = useState(null) // 'ended' | 'moved' | null
  // 현장에서 실수로 잘못 눌러 제보가 쌓이는 걸 막기 위한 확인 단계(2026-09-14,
  // 카포전 현장 배포 전 요청) — 버튼을 눌러도 바로 제보되지 않고, 한 번 더
  // "제보할게요"를 눌러야 실제로 reportMarker()가 호출된다.
  const [confirmKind, setConfirmKind] = useState(null) // 'ended' | 'moved' | null

  const dateRange = formatDateRange(localEvent)
  const timeRange = formatTimeRange(localEvent)
  const location = formatLocation(localEvent)
  const directionsUrl = kakaoDirectionsUrl(localEvent)
  const distanceLabel = formatDistance(distanceTo(me, localEvent))

  const endedCount = localEvent.ended_reports || 0
  const isEnded = endedCount >= endedThreshold
  // localStorage는 "같은 사람이 여러 번 안 누르게" 막는 용도일 뿐 — 서버가 진실.
  // admin이 제보를 초기화하면 서버는 카운트를 0으로 돌려주는데, 예전 로컬 플래그가
  // 남아있으면 그 기기에서만 버튼이 "제보했어요"로 영구 고정되는 버그가 있었다
  // (2026-09-14, 백엔드 세션 진단) — endedCount로 로컬 플래그를 다시 검증한다.
  const reportedEnded = isEnded || (endedCount >= 1 && reportedLocally(localEvent.id, 'ended'))
  // location_changed는 마커 단위 사실(누가 제보했든 전역으로 하나)이라 서버 값만 믿으면
  // 충분 — 로컬스토리지로 따로 기억하면 admin이 해제해도 그 기기에서만 안 풀리는
  // 같은 버그가 재현된다.
  const reportedMoved = localEvent.location_changed

  // 서버가 0을 내려주면(제보가 없거나 admin이 정리함) 이 기기의 낡은 플래그도 지운다.
  useEffect(() => {
    if (endedCount === 0) clearReportedLocally(localEvent.id, 'ended')
  }, [localEvent.id, endedCount])

  function handleReport(kind) {
    if (reporting) return
    setReporting(kind)
    reportMarker(localEvent.id, kind)
      .then((res) => {
        markReportedLocally(localEvent.id, kind)
        setLocalEvent((prev) => ({
          ...prev,
          ended_reports: kind === 'ended' ? res.ended_reports ?? (prev.ended_reports || 0) + 1 : prev.ended_reports,
          location_changed: kind === 'moved' ? true : prev.location_changed,
        }))
        onReportSuccess?.('제보 완료. 고마워요!')
        onRefreshMarkers?.()
      })
      .catch((err) => onReportError?.(err.message))
      .finally(() => setReporting(null))
  }

  function handleConfirmReport() {
    const kind = confirmKind
    setConfirmKind(null)
    handleReport(kind)
  }

  const live = isLiveNow(localEvent, now)
  const ended = hasEnded(localEvent, now)
  const result = resultLabel(localEvent)
  const hasBadge = live || endedCount >= 1 || localEvent.location_changed
  const photo = venuePhoto(localEvent)

  return (
    <>
      {onBack && !photo && (
        <button className="sheet-back" type="button" onClick={onBack}>
          ← 목록
        </button>
      )}

      {photo && (
        <div className="sheet-photo-wrap">
          <img
            className={`sheet-photo${photo.fit === 'contain' ? ' sheet-photo--contain' : ''}`}
            src={photo.url}
            alt={localEvent.building_name || ''}
            loading="lazy"
          />
          {onBack && (
            <button className="sheet-back sheet-back--overlay" type="button" onClick={onBack} aria-label="목록으로">
              ←
            </button>
          )}
        </div>
      )}

      {hasBadge && (
        <div className="sheet-badge-row">
          {live && <span className="sheet-badge sheet-badge--live">🔴 지금 진행 중</span>}
          {isEnded && <span className="sheet-badge sheet-badge--ended">종료됨</span>}
          {!isEnded && endedCount >= 1 && <span className="sheet-badge">⚠ 종료 제보 {endedCount}건</span>}
          {localEvent.location_changed && <span className="sheet-badge">⚠ 장소변경</span>}
        </div>
      )}

      <h2 className="sheet-title">
        {localEvent.title}
        {result && (
          <span className={`result-badge result-badge--lg result-badge--${localEvent.result}`}>{result}</span>
        )}
      </h2>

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
        {distanceLabel && (
          <div className="sheet-info-row">
            <dt>거리</dt>
            <dd>내 위치에서 {distanceLabel}</dd>
          </div>
        )}
        {localEvent.summary && (
          <div className="sheet-info-row">
            <dt>내용</dt>
            <dd className="sheet-summary-scroll">
              {/* 백엔드가 summary를 실제 줄바꿈("\n")으로 구조화(2026-09-16) —
                  "HH:MM 내용"은 시간을 별도 칸으로 분리해 표처럼 정렬하고,
                  "[n] ..." 부스 항목은 들여쓰기, 빈 줄은 그룹 사이 여백으로 렌더.
                  Figma 시안(Bottom Sheet — 내용 예시) 컨펌 반영. 내용이 길면
                  시트 전체가 늘어나지 않고 이 영역 안에서만 스크롤된다. */}
              {(() => {
                const lines = localEvent.summary.split('\n')
                // 기본 요약문(축구/야구/해킹 등)은 줄바꿈 없는 한 줄짜리 설명문이라
                // header처럼 굵게 나오면 어색함 — 구조화된(여러 줄) summary에만
                // 헤더/시간/항목 스타일을 적용한다(2026-09-16, 백엔드 관찰 반영).
                const structured = lines.length > 1
                return lines.map((line, i) => {
                  if (line === '') return <div key={i} className="sheet-summary-gap" />
                  const timeMatch = structured && line.match(/^(\d{2}:\d{2})\s(.+)$/)
                  if (timeMatch) {
                    return (
                      <div key={i} className="sheet-summary-line sheet-summary-line--time">
                        <span className="sheet-summary-time">{timeMatch[1]}</span>
                        <span>{timeMatch[2]}</span>
                      </div>
                    )
                  }
                  if (structured && line.startsWith('[')) {
                    return (
                      <div key={i} className="sheet-summary-line sheet-summary-line--item">
                        {line}
                      </div>
                    )
                  }
                  return (
                    <div key={i} className={`sheet-summary-line${structured ? ' sheet-summary-line--header' : ''}`}>
                      {line}
                    </div>
                  )
                })
              })()}
            </dd>
          </div>
        )}
      </dl>

      {ended ? (
        <p className="sheet-confirm-hint">종료된 행사에요.</p>
      ) : confirmKind ? (
        <div className="sheet-confirm">
          <p className="sheet-confirm-text">
            {confirmKind === 'ended' ? '여기가 벌써 끝났나요?' : '위치가 실제로 바뀌었나요?'}
          </p>
          <p className="sheet-confirm-hint">
            {confirmKind === 'ended'
              ? '다른 방문자에게 "종료됨"으로 표시될 수 있어요. 확실할 때만 제보해 주세요.'
              : '다른 방문자에게 ⚠ 장소변경 배지가 표시돼요.'}
          </p>
          <div className="sheet-confirm-actions">
            <button className="sheet-report-btn" type="button" onClick={() => setConfirmKind(null)}>
              취소
            </button>
            <button className="sheet-directions-btn" type="button" onClick={handleConfirmReport}>
              제보할게요
            </button>
          </div>
        </div>
      ) : (
        <div className="sheet-report-row">
          <button
            className="sheet-report-btn"
            type="button"
            disabled={reportedEnded || reporting === 'ended'}
            onClick={() => setConfirmKind('ended')}
          >
            {reporting === 'ended' ? '제보 중...' : reportedEnded ? '제보했어요' : '여기 벌써 끝났어요'}
          </button>
          <button
            className="sheet-report-btn"
            type="button"
            disabled={reportedMoved || reporting === 'moved'}
            onClick={() => setConfirmKind('moved')}
          >
            {reporting === 'moved' ? '제보 중...' : reportedMoved ? '제보했어요' : '위치가 바뀌었어요'}
          </button>
        </div>
      )}

      {localEvent.source_url && (
        <a className="sheet-source-btn" href={localEvent.source_url} target="_blank" rel="noreferrer">
          {sourceLinkLabel(localEvent)} ↗
        </a>
      )}

      {directionsUrl && (
        <a className="sheet-directions-btn" href={directionsUrl} target="_blank" rel="noreferrer">
          길찾기
        </a>
      )}
    </>
  )
}
