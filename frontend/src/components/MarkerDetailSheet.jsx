import { Fragment, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  formatLocation,
  formatWhen,
  josa,
  kakaoDirectionsUrl,
  googleCalendarUrl,
  sourceLinkLabel,
  isLiveNow,
  isEventEnded,
  splitInline,
  parseSummaryLine,
  plainSummary,
  categoryLongLabel,
  hasFood,
  foodLabel,
  findSignupLink,
} from '../eventFormat'
import { distanceTo, formatDistance } from '../geo'
import { reportMarker } from '../api'
import { CheckIcon } from '../icons'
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

// 행사 사진 — 건물/장소 사진(가로)과 학회 포스터(세로) 둘 다 온다(2026-09-23
// 방향 확정). 서버가 방향을 안 내려주므로 로드된 실제 이미지 크기로 판단:
// 세로가 더 길면 포스터로 보고 꽉 안 채우고(contain, 높이 캡) 레터박스 허용,
// 가로면 Figma photo 칸(350×188)에 맞춰 크롭(cover)한다.
// 포스터 크게 보기(F28, 2026-11-18, Cowork Figma 445:2332 확정) — posterLightboxOpenRef는
// 열려 있는 동안 바깥의 Esc·바깥클릭(PC) 핸들러가 상세 시트 전체를 같이 닫아버리지
// 않게 막는 용도(라이트박스는 이 컴포넌트 안에서 포털로 뜨는 별개 레이어라 시트의
// sheetRef DOM 바깥으로 나간다 — useOutsideClick은 순수 DOM 기준이라 ref로 걸러야 함).
function EventPhoto({ src, alt, onBack, posterLightboxOpenRef }) {
  const [orientation, setOrientation] = useState(null) // null(로딩중) | 'landscape' | 'portrait'
  const [lightboxOpen, setLightboxOpen] = useState(false)
  const triggerRef = useRef(null)

  useEffect(() => {
    if (posterLightboxOpenRef) posterLightboxOpenRef.current = lightboxOpen
  }, [lightboxOpen, posterLightboxOpenRef])

  function handleLoad(e) {
    const { naturalWidth, naturalHeight } = e.target
    setOrientation(naturalHeight > naturalWidth ? 'portrait' : 'landscape')
  }

  // 닫으면 포스터 버튼으로 포커스 복귀(Figma 445:2432 접근성 규칙).
  function closeLightbox() {
    setLightboxOpen(false)
    triggerRef.current?.focus()
  }

  return (
    <div className="sheet-photo-wrap">
      <button
        ref={triggerRef}
        type="button"
        className="sheet-photo-trigger"
        onClick={() => setLightboxOpen(true)}
        aria-label="포스터 크게 보기"
      >
        <img
          className={`sheet-photo${orientation ? ` sheet-photo--${orientation}` : ''}`}
          src={src}
          alt={alt}
          loading="lazy"
          onLoad={handleLoad}
        />
        <span className="sheet-photo-expand" aria-hidden="true">
          ⤢
        </span>
      </button>
      {onBack && (
        <button
          className="detail-back detail-back--overlay"
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onBack()
          }}
          aria-label="목록으로"
        >
          ←
        </button>
      )}
      {lightboxOpen && <PosterLightbox src={src} alt={alt} onClose={closeLightbox} />}
    </div>
  )
}

const POSTER_HINT_KEY = 'mapit:poster-hint-seen'
const clampZoom = (s) => Math.min(4, Math.max(1, s))
const pointerDist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

// 손가락 벌리기·두 번 눌러 확대(최대 4배, 두 번 누르면 2.5배 ↔ 원래), PC는 휠로
// 확대. 확대 중엔 끌어서 이동, 원래 크기일 때만 바깥 누름·아래로 밀기로 닫힘.
// ✕·Esc·뒤로가기는 확대 여부와 무관하게 항상 닫는다 — 뒤로가기는 열 때 history를
// 한 칸 쌓아서 구현(popstate가 오면 onClose만 부르고 또 back()하지 않는다).
function PosterLightbox({ src, alt, onClose }) {
  const [scale, setScale] = useState(1)
  const [pos, setPos] = useState({ x: 0, y: 0 })
  const [showHint, setShowHint] = useState(false)
  const closeBtnRef = useRef(null)
  const pointersRef = useRef(new Map())
  const pinchRef = useRef(null) // { dist, scale }
  const dragRef = useRef(null) // { x, y, posX, posY }
  const lastTapRef = useRef(0)

  useEffect(() => {
    closeBtnRef.current?.focus()
    history.pushState({ mapitPosterLightbox: true }, '')
    const onPop = () => onClose()
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('popstate', onPop)
    document.addEventListener('keydown', onKey)
    // 열려 있는 동안 뒤 시트·지도가 안 움직이게(Figma 규칙) — 지도는 이 층이 화면
    // 전체를 덮어서 이미 입력을 못 받지만, body 스크롤은 별도로 막아야 한다.
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    let hintTimer = null
    try {
      if (!localStorage.getItem(POSTER_HINT_KEY)) {
        setShowHint(true)
        localStorage.setItem(POSTER_HINT_KEY, '1')
        hintTimer = setTimeout(() => setShowHint(false), 2000)
      }
    } catch {
      // 저장소 막힌 환경 — 안내는 그냥 생략(다음에도 매번 뜨는 게 더 거슬림)
    }
    return () => {
      window.removeEventListener('popstate', onPop)
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
      clearTimeout(hintTimer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function requestClose() {
    history.back() // popstate 핸들러가 실제 onClose를 부른다
  }

  function toggleZoom() {
    if (scale > 1) {
      setScale(1)
      setPos({ x: 0, y: 0 })
    } else {
      setScale(2.5)
    }
  }

  function handlePointerDown(e) {
    // 일부 환경(오래된 Android WebView 등)에서 포인터가 이미 끝난 뒤면
    // NotFoundError를 던진다 — 캡처 실패해도 핀치·두 번 누름 로직은 계속 돼야 함.
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId)
    } catch {
      // no-op
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointersRef.current.size === 2) {
      const [a, b] = [...pointersRef.current.values()]
      pinchRef.current = { dist: pointerDist(a, b), scale }
      dragRef.current = null
      return
    }
    const now = Date.now()
    if (now - lastTapRef.current < 300) {
      lastTapRef.current = 0
      toggleZoom()
    } else {
      lastTapRef.current = now
    }
    dragRef.current = { x: e.clientX, y: e.clientY, posX: pos.x, posY: pos.y }
  }

  function handlePointerMove(e) {
    if (!pointersRef.current.has(e.pointerId)) return
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointersRef.current.size === 2 && pinchRef.current) {
      const [a, b] = [...pointersRef.current.values()]
      setScale(clampZoom(pinchRef.current.scale * (pointerDist(a, b) / pinchRef.current.dist)))
      return
    }
    if (pointersRef.current.size === 1 && dragRef.current && scale > 1) {
      setPos({
        x: dragRef.current.posX + (e.clientX - dragRef.current.x),
        y: dragRef.current.posY + (e.clientY - dragRef.current.y),
      })
    }
  }

  function handlePointerUp(e) {
    const drag = dragRef.current
    pointersRef.current.delete(e.pointerId)
    if (pointersRef.current.size < 2) pinchRef.current = null
    if (pointersRef.current.size === 0) {
      // 원래 크기일 때만: 아래로 충분히 끌면 닫기(가로로 많이 번지면 의도한 스와이프가 아님)
      if (scale === 1 && drag) {
        const dy = e.clientY - drag.y
        const dx = e.clientX - drag.x
        if (dy > 80 && Math.abs(dx) < 60) {
          dragRef.current = null
          requestClose()
          return
        }
      }
      dragRef.current = null
      if (scale <= 1) {
        setScale(1)
        setPos({ x: 0, y: 0 })
      }
    }
  }

  function handleWheel(e) {
    e.preventDefault()
    const next = clampZoom(scale - e.deltaY * 0.01)
    setScale(next)
    if (next <= 1) setPos({ x: 0, y: 0 })
  }

  // 바깥(배경) 클릭만 닫기 대상 — 포스터 자체 클릭은 이미지 쪽 핸들러(두 번 눌러 확대)가 맡는다.
  // 시트 바깥 onClick={onClose}까지 안 번지게 항상 stopPropagation(모바일 sheet-backdrop 대비).
  function handleBackdropClick(e) {
    e.stopPropagation()
    if (e.target === e.currentTarget && scale === 1) requestClose()
  }

  return createPortal(
    <div className="poster-lightbox" onClick={handleBackdropClick} onWheel={handleWheel}>
      <button type="button" className="poster-lightbox-close" onClick={requestClose} aria-label="닫기" ref={closeBtnRef}>
        ✕
      </button>
      <img
        src={src}
        alt={alt}
        className="poster-lightbox-img"
        draggable={false}
        style={{ transform: `translate(${pos.x}px, ${pos.y}px) scale(${scale})` }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />
      {showHint && <div className="poster-lightbox-hint t-caption">두 손가락으로 벌려 확대 · 두 번 눌러 확대</div>}
    </div>,
    document.body,
  )
}

// S5 — 지도 마커를 클릭했을 때 뜨는 하단 상세 시트. Figma Components "Bottom Sheet"
// (18:26)와 Screens "01 기본 흐름"·"03 상세·현장 제보" 기준(2026-10-02).
// group: 그 위치의 행사 배열. 1건이면 바로 상세, 2건 이상이면 목록 → 선택 → 상세.
//
// me: 내 위치({lat,lng} | null) — 거리 표시(§2-4)에 사용.
// "끝남"은 isEventEnded(event.ended 서버값 또는 예정 종료 시각 경과)만 본다 — 종료
// 제보 건수로 자동 종료 처리하던 규칙은 없앴다(F7, 2026-10-07).
// onReportSuccess/onReportError: 제보 결과 토스트를 부모(MapView)에 위임.
// onRefreshMarkers: 제보 성공 후 지도 핀 색(회색 전환 등)을 조용히 갱신.
export default function MarkerDetailSheet({
  group,
  subIndex,
  onSubIndexChange,
  onClose,
  me,
  now,
  onReportSuccess,
  onReportError,
  onRefreshMarkers,
}) {
  const sheetRef = useRef(null)
  // 포스터 라이트박스(F28)는 포털로 document.body에 뜨는 별개 레이어라 sheetRef
  // DOM 바깥에 있음 — 열려 있는 동안은 PC 바깥클릭으로 시트 전체가 같이 닫히면 안 됨.
  const posterLightboxOpenRef = useRef(false)
  // PC는 배경 딤 없이 지도 위에 떠서(계속 조작 가능하게) backdrop onClick이 안
  // 먹는다 — 바깥 클릭 시 닫히게 별도로 감지(§useOutsideClick, 2026-09-16).
  useOutsideClick(
    sheetRef,
    () => {
      if (!posterLightboxOpenRef.current) onClose()
    },
    Boolean(group && group.length > 0),
  )

  // subIndex는 MapView가 들고 있음(F24 — 지도 쪽이 "어느 핀을 또렷하게 둘지"
  // 알아야 해서 끌어올림). 다른 위치를 열면 목록 화면으로 리셋은 MapView의
  // selectGroup/selectZone이 이미 처리 — 여기서는 드래그 상태만 리셋.
  useEffect(() => {
    setDragY(0)
  }, [group])

  // 손잡이를 아래로 끌어 닫기 — 손잡이가 보이면 사람들은 끌어 본다. 80px 넘게
  // 내리면 닫고, 덜 내리면 제자리로 돌아온다.
  const dragStartRef = useRef(null)
  const [dragY, setDragY] = useState(0)

  function handleGrabStart(e) {
    dragStartRef.current = e.clientY
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  function handleGrabMove(e) {
    if (dragStartRef.current == null) return
    setDragY(Math.max(0, e.clientY - dragStartRef.current))
  }

  function handleGrabEnd() {
    if (dragStartRef.current == null) return
    dragStartRef.current = null
    if (dragY > 80) onClose()
    setDragY(0)
  }

  // 키보드 사용자는 Esc로 닫는다.
  const isOpen = Boolean(group && group.length > 0)
  useEffect(() => {
    if (!isOpen) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape' && !posterLightboxOpenRef.current) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  if (!group || group.length === 0) return null

  const showList = group.length > 1 && subIndex == null
  const event = group.length === 1 ? group[0] : subIndex != null ? group[subIndex] : null

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        ref={sheetRef}
        className={`sheet sheet--marker${dragY > 0 ? ' sheet--dragging' : ''}`}
        style={dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined}
        role="dialog"
        aria-label={showList ? '이 위치의 행사 목록' : '행사 상세'}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 닫기(✕)는 PC 전용 — 모바일은 손잡이 + 하단 "닫기" 버튼(App.css에서 전환) */}
        <button className="sheet-close" type="button" onClick={onClose} aria-label="닫기">
          ✕
        </button>
        <div
          className="sheet-grabber"
          aria-hidden="true"
          onPointerDown={handleGrabStart}
          onPointerMove={handleGrabMove}
          onPointerUp={handleGrabEnd}
          onPointerCancel={handleGrabEnd}
        >
          <span />
        </div>

        {showList ? (
          <SheetList group={group} me={me} now={now} onPick={onSubIndexChange} />
        ) : (
          <SheetDetail
            key={event.id ?? event.title}
            event={event}
            me={me}
            now={now}
            onBack={group.length > 1 ? () => onSubIndexChange(null) : null}
            onClose={onClose}
            onReportSuccess={onReportSuccess}
            onReportError={onReportError}
            onRefreshMarkers={onRefreshMarkers}
            posterLightboxOpenRef={posterLightboxOpenRef}
          />
        )}
      </div>
    </div>
  )
}

// 겹침 목록 — Figma "03 겹침 목록"(20:105). 분류 태그는 데이터에 분류가 없어 넣지 않았다.
// F15(2026-10-15) — 끝난 행사는 맨 아래 "지난 행사" 묶음으로 내린다(일정 탭 F10과 같은
// 규칙). 최근에 끝난 것이 위. onPick에는 group 안의 원래 번호를 넘긴다.
// 제목 건수는 핀의 건수 딱지와 맞춰 아직 안 끝난 행사 수(전부 끝났으면 전체 수).
function SheetList({ group, me, now, onPick }) {
  const place = formatLocation(group[0])
  const indexed = group.map((e, i) => ({ e, i }))
  const upcoming = indexed.filter(({ e }) => !isEventEnded(e, now))
  const past = indexed.filter(({ e }) => isEventEnded(e, now)).reverse()
  const count = upcoming.length > 0 ? upcoming.length : group.length
  return (
    <div className="detail-scroll detail-scroll--list">
      <h2 className="t-heading detail-list-title">
        이 위치의 행사 {count}건{place ? ` · ${place}` : ''}
      </h2>
      {upcoming.length > 0 && (
        <ul className="detail-list">
          {upcoming.map(({ e, i }) => (
            <SheetListItem key={e.id ?? i} event={e} me={me} now={now} onPick={() => onPick(i)} />
          ))}
        </ul>
      )}
      {past.length > 0 && (
        <div className={upcoming.length > 0 ? 'detail-list-past' : undefined}>
          <div className="detail-list-past-heading">지난 행사 {past.length}건</div>
          <ul className="detail-list">
            {past.map(({ e, i }) => (
              <SheetListItem key={e.id ?? i} event={e} me={me} now={now} ended onPick={() => onPick(i)} />
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function SheetListItem({ event: e, me, now, ended = false, onPick }) {
  const live = !ended && isLiveNow(e, now)
  const dist = formatDistance(distanceTo(me, e))
  return (
    <li>
      <button className={`detail-list-item${ended ? ' detail-list-item--ended' : ''}`} type="button" onClick={onPick}>
        <span className="detail-list-text">
          <span className="t-body-med detail-list-name">
            {e.title}
            {live && <span className="badge badge--live t-badge">LIVE</span>}
            {ended && <span className="badge badge--ended t-badge">종료</span>}
          </span>
          <span className="t-caption detail-list-meta">
            {formatWhen(e)}
            {dist ? ` · ${dist}` : ''}
          </span>
        </span>
        <span className="detail-list-chevron" aria-hidden="true">
          ›
        </span>
      </button>
    </li>
  )
}

// 내용 줄 — 백엔드가 summary를 실제 줄바꿈("\n")으로 구조화(2026-09-16):
// "HH:MM 내용"은 시간을 별도 칸으로 분리해 표처럼 정렬하고, "[n] ..." 부스 항목은
// 들여쓰기, 빈 줄은 그룹 사이 여백으로 그린다.
// 길면 처음 다섯 줄만 보이고 "더 보기"로 펼친다 — 스크롤되는 시트 안에 또 스크롤
// 영역을 두면 손가락이 어느 쪽을 움직이는지 헷갈려서 바꿨다(2026-10-02).
const SUMMARY_LINES = 5

// 내용의 표기(**굵게**, ==초록==, [글](주소), 줄 머리 ## · -)를 React 요소로 그린다.
// 사용자 제보 글도 들어오므로 HTML로 넣지 않는다. 링크는 splitInline이 http(s)만 통과시킨다.
function renderParts(parts) {
  return parts.map((p, j) => {
    if (p.kind === 'text') return <Fragment key={j}>{p.text}</Fragment>
    if (p.kind === 'bold') return <strong key={j}>{renderParts(p.children)}</strong>
    if (p.kind === 'green') return <span key={j} className="sheet-summary-green">{renderParts(p.children)}</span>
    return (
      <a key={j} className="sheet-summary-link" href={p.href} target="_blank" rel="noopener noreferrer">
        {renderParts(p.children)}
      </a>
    )
  })
}

function SummaryRow({ summary }) {
  const [expanded, setExpanded] = useState(false)
  const lines = summary.split('\n')
  // 표기는 관리자가 넣은 것만 — 자동으로 굵히거나 바꾸지 않는다(2026-10-05, F5·F6).
  const structured = lines.length > 1
  const tooLong = structured ? lines.length > SUMMARY_LINES : plainSummary(summary).length > 120
  const shown = structured && !expanded ? lines.slice(0, SUMMARY_LINES) : lines

  return (
    <div className="detail-info-row">
      <dt className="t-caption">내용</dt>
      <dd className="t-body">
        <div className={!structured && tooLong && !expanded ? 'detail-summary--clamp' : undefined}>
          {shown.map((line, i) => {
            const p = parseSummaryLine(line, structured)
            if (p.kind === 'gap') return <div key={i} className="sheet-summary-gap" />
            if (p.kind === 'h') {
              return (
                <div key={i} className="sheet-summary-line sheet-summary-line--h">
                  {renderParts(splitInline(p.body))}
                </div>
              )
            }
            if (p.kind === 'li') {
              return (
                <div key={i} className="sheet-summary-line sheet-summary-line--li">
                  <span className="sheet-summary-bullet" aria-hidden="true">•</span>
                  <span>{renderParts(splitInline(p.body))}</span>
                </div>
              )
            }
            if (p.kind === 'time') {
              return (
                <div key={i} className="sheet-summary-line sheet-summary-line--time">
                  <span className="sheet-summary-time">{p.time}</span>
                  <span>{renderParts(splitInline(p.body))}</span>
                </div>
              )
            }
            if (p.kind === 'item') {
              return (
                <div key={i} className="sheet-summary-line sheet-summary-line--item">
                  {renderParts(splitInline(p.body))}
                </div>
              )
            }
            return (
              <div key={i} className="sheet-summary-line">
                {renderParts(splitInline(p.body))}
              </div>
            )
          })}
        </div>
        {tooLong && (
          <button type="button" className="t-caption detail-more" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded}>
            {expanded ? '접기' : '더 보기'}
          </button>
        )}
      </dd>
    </div>
  )
}

// 장소·일시(·거리·내용) 정보 줄 — Figma info/row: 라벨 Caption 52px + 값 Body.
function InfoRows({ event, location, distanceLabel, compact, calendarUrl }) {
  const food = hasFood(event)
  const signup = food ? findSignupLink(event.summary) : null
  return (
    <dl className="detail-info">
      {location && (
        <div className="detail-info-row">
          <dt className="t-caption">장소</dt>
          <dd className="t-body">{location}</dd>
        </div>
      )}
      <div className="detail-info-row">
        <dt className="t-caption">일시</dt>
        <dd className="t-body detail-info-when">
          {formatWhen(event)}
          {/* F20/F21(2026-10-25) — 전체 폭 버튼 대신 일시 줄 오른쪽 작은 링크로(Figma S4) */}
          {calendarUrl && (
            <a className="chip chip--mini" href={calendarUrl} target="_blank" rel="noreferrer">
              + 캘린더
            </a>
          )}
        </dd>
      </div>
      {food && (
        <div className="detail-info-row">
          <dt className="t-caption">제공</dt>
          <dd className="t-body">
            {event.food_note || foodLabel(event)}
            {signup && (
              <a className="detail-signup-link t-body" href={signup.url} target="_blank" rel="noreferrer">
                {signup.label} ↗
              </a>
            )}
          </dd>
        </div>
      )}
      {!compact && distanceLabel && (
        <div className="detail-info-row">
          <dt className="t-caption">거리</dt>
          <dd className="t-body">내 위치에서 {distanceLabel}</dd>
        </div>
      )}
      {!compact && event.summary && <SummaryRow summary={event.summary} />}
      {/* F11(2026-10-25) — 버튼 줄에서 뺀 원문 링크를 정보 줄로(Figma 390:1567) — 하단이
          진짜 한 줄이 되도록. */}
      {!compact && event.source_url && (
        <div className="detail-info-row">
          <dt className="t-caption">원문</dt>
          <dd className="t-body">
            <a className="detail-source-link" href={event.source_url} target="_blank" rel="noreferrer">
              {sourceLinkLabel(event)} ↗
            </a>
          </dd>
        </div>
      )}
    </dl>
  )
}

function SheetDetail({
  event,
  me,
  now,
  onBack,
  onClose,
  onReportSuccess,
  onReportError,
  onRefreshMarkers,
  posterLightboxOpenRef,
}) {
  // 제보 성공 시 배지·버튼 상태를 즉시 반영하기 위한 로컬 사본(낙관적 업데이트).
  // 서버 재조회 없이도 같은 시트를 계속 보고 있는 동안 상태가 맞게 보인다.
  const [localEvent, setLocalEvent] = useState(event)
  const [reporting, setReporting] = useState(null) // 'ended' | 'moved' | 'wrong' | null
  // 화면 단계 — detail: 상세 / confirm-ended: 종료 제보 확인(오조작 방지, 2026-09-14) /
  // moved-form: 위치 변경 입력 / moved-done: 위치 변경 접수 완료 / issue-pick: "문제 제보"
  // 눌렀을 때 무엇인지 고르기 / issue-other: "다른 문제" 글 입력(F11, 2026-10-25).
  const [mode, setMode] = useState('detail')
  const [movedPlace, setMovedPlace] = useState('')
  const [movedNote, setMovedNote] = useState('')
  const [issueNote, setIssueNote] = useState('')

  const location = formatLocation(localEvent)
  const directionsUrl = kakaoDirectionsUrl(localEvent)
  const calendarUrl = googleCalendarUrl(localEvent)
  const distanceLabel = formatDistance(distanceTo(me, localEvent))

  const endedCount = localEvent.ended_reports || 0
  // "끝남"은 isEventEnded(서버 ended 또는 예정 종료 시각 경과)만 본다 — 종료 제보가
  // 쌓여도 자동으로 끝난 걸로 바뀌지 않는다(F7, 2026-10-07). endedCount는 "⚠ 종료
  // 제보 N건" 안내와 로컬 중복 제보 방지에만 쓴다.
  const ended = isEventEnded(localEvent, now)
  // localStorage는 "같은 사람이 여러 번 안 누르게" 막는 용도일 뿐 — 서버가 진실.
  // admin이 제보를 초기화하면 서버는 카운트를 0으로 돌려주는데, 예전 로컬 플래그가
  // 남아있으면 그 기기에서만 버튼이 "제보했어요"로 영구 고정되는 버그가 있었다
  // (2026-09-14, 백엔드 세션 진단) — endedCount로 로컬 플래그를 다시 검증한다.
  const reportedEndedHere = endedCount >= 1 && reportedLocally(localEvent.id, 'ended')
  const reportedEnded = ended || reportedEndedHere
  // location_changed는 마커 단위 사실(누가 제보했든 전역으로 하나)이라 서버 값만 믿으면
  // 충분 — 로컬스토리지로 따로 기억하면 admin이 해제해도 그 기기에서만 안 풀리는
  // 같은 버그가 재현된다.
  const reportedMoved = localEvent.location_changed
  // "다른 문제"는 서버에 집계 필드가 없어서(종료·위치변경과 달리) 로컬 기억만으로
  // "접수됨" 표시를 한다(F11, 2026-10-25).
  const reportedWrong = reportedLocally(localEvent.id, 'wrong')

  // 서버가 0을 내려주면(제보가 없거나 admin이 정리함) 이 기기의 낡은 플래그도 지운다.
  useEffect(() => {
    if (endedCount === 0) clearReportedLocally(localEvent.id, 'ended')
  }, [localEvent.id, endedCount])

  function applyReported(kind, res) {
    markReportedLocally(localEvent.id, kind)
    setLocalEvent((prev) => ({
      ...prev,
      ended_reports: kind === 'ended' ? (res?.ended_reports ?? (prev.ended_reports || 0) + 1) : prev.ended_reports,
      location_changed: kind === 'moved' ? true : prev.location_changed,
    }))
    onReportSuccess?.('제보 완료. 고마워요!')
    onRefreshMarkers?.()
  }

  function handleReportEnded() {
    if (reporting) return
    setMode('detail')
    setReporting('ended')
    reportMarker(localEvent.id, 'ended')
      .then((res) => applyReported('ended', res))
      .catch((err) => onReportError?.(err.message))
      .finally(() => setReporting(null))
  }

  // 위치 변경 제보 — 새 장소·설명을 제보의 note로 함께 보낸다(4-4절, 2026-10-05).
  // 현장 제보 카드에 같이 보여 운영자가 확인한다. note는 서버에서 500자로 잘린다.
  function handleReportMoved() {
    const place = movedPlace.trim()
    if (reporting || !place) return
    const extra = movedNote.trim()
    const note = `새 장소: ${place}` + (extra ? ` — ${extra}` : '')
    setReporting('moved')
    reportMarker(localEvent.id, 'moved', note)
      .then((res) => {
        applyReported('moved', res)
        setMode('moved-done')
      })
      .catch((err) => onReportError?.(err.message))
      .finally(() => setReporting(null))
  }

  // "다른 문제" — 기존 POST /markers/:id/report { kind: "wrong", note } 그대로(백엔드
  // 변경 없음, admin 현장 제보 카드에 "정보오류"로 이미 나옴). 핀 색·필터에 영향 없는
  // 제보라 applyReported(건수 패치·재조회)는 안 씀 — 로컬 "접수됨" 표시만 남긴다.
  function handleReportWrong() {
    const note = issueNote.trim()
    if (reporting || !note) return
    setReporting('wrong')
    reportMarker(localEvent.id, 'wrong', note)
      .then(() => {
        markReportedLocally(localEvent.id, 'wrong')
        setIssueNote('')
        onReportSuccess?.('제보를 보냈어요. 고마워요!')
        setMode('issue-pick')
      })
      .catch((err) => onReportError?.(err.message))
      .finally(() => setReporting(null))
  }

  const live = isLiveNow(localEvent, now)

  // 버그(2026-10-17, 7주차 피드백 조사 중 발견): ended가 빠져 있어서, 아무도
  // "벌써 끝났어요"를 안 눌렀는데 시간만 지나 끝난 행사(endedCount=0)는 이 줄
  // 전체가 안 그려져서 "종료" 배지가 빠져 있었다 — 하단 "종료된 행사예요" 안내·
  // 제보 버튼 숨김은 별개 ended 변수를 써서 정상이었던 것과 안 맞음.
  const isZone = localEvent.category === '공사/통제'
  // F21(2026-10-25) — 분류 딱지(회색)·식사·간식 딱지(민트). 공사/통제는 이미 badge--zone으로
  // 따로 있어서 겹치지 않게 뺀다.
  const categoryLabel = !isZone ? categoryLongLabel(localEvent.category) : null
  const food = hasFood(localEvent)

  const badges = (isZone || categoryLabel || food || live || ended || endedCount >= 1 || localEvent.location_changed) && (
    <div className="detail-badges">
      {isZone && <span className="badge badge--zone t-badge">공사/통제</span>}
      {categoryLabel && <span className="badge badge--category t-badge">{categoryLabel}</span>}
      {food && <span className="badge badge--food t-badge">🍽 {foodLabel(localEvent)}</span>}
      {live && <span className="badge badge--live t-badge">🔴 지금 진행 중</span>}
      {ended && <span className="badge badge--ended t-badge">종료</span>}
      {!ended && endedCount >= 1 && <span className="badge t-badge">⚠ 종료 제보 {endedCount}건</span>}
      {localEvent.location_changed && <span className="badge t-badge">⚠ 장소변경</span>}
    </div>
  )

  // ---- 위치 변경: 입력(229:4360) / 접수 완료(229:4602) ----
  if (mode === 'moved-form' || mode === 'moved-done') {
    return (
      <div className="detail-scroll">
        {badges}
        <h2 className="t-title detail-title">{localEvent.title}</h2>
        <InfoRows event={localEvent} location={location} compact />

        {mode === 'moved-form' ? (
          <div className="moved-form">
            <h3 className="t-title">위치가 바뀌었어요</h3>
            <label className="moved-field">
              <span className="t-caption moved-label">현재 운영 장소</span>
              <input
                className="t-body moved-input"
                type="text"
                value={movedPlace}
                maxLength={100}
                onChange={(e) => setMovedPlace(e.target.value)}
                disabled={reporting === 'moved'}
              />
            </label>
            <label className="moved-field">
              <span className="t-caption moved-label">추가 설명 (선택)</span>
              <textarea
                className="t-body moved-input moved-input--note"
                value={movedNote}
                maxLength={300}
                onChange={(e) => setMovedNote(e.target.value)}
                disabled={reporting === 'moved'}
              />
            </label>
            <p className="t-caption detail-note">
              {location ? `현재 지도 위치는 ${josa(location, '이에요', '예요')}. ` : ''}제보한 위치는 확인 후 반영돼요.
            </p>
            <div className="moved-actions">
              <button type="button" className="btn btn--secondary t-button moved-cancel" onClick={() => setMode('detail')}>
                취소
              </button>
              <button
                type="button"
                className="btn btn--primary t-button"
                onClick={handleReportMoved}
                disabled={!movedPlace.trim()}
                aria-busy={reporting === 'moved' || undefined}
              >
                {reporting === 'moved' && <span className="btn-spinner" aria-hidden="true" />}
                {reporting === 'moved' ? '보내는 중…' : '위치 제보 보내기'}
              </button>
            </div>
          </div>
        ) : (
          <div className="moved-form">
            <span className="report-done-check">
              <CheckIcon />
            </span>
            <h3 className="t-title">위치 변경 제보를 받았어요</h3>
            <div className="report-summary">
              <p className="t-caption report-summary-label">제보한 현재 운영 장소</p>
              <p className="t-body report-summary-text">{movedPlace.trim()}</p>
            </div>
            <p className="t-caption detail-note">
              아직 위치가 확인되거나 변경된 것은 아니에요.
              {location ? ` 확인 전까지 지도에는 ${josa(location, '으로', '로')} 표시돼요.` : ''}
            </p>
            <button type="button" className="btn btn--primary t-button" onClick={() => setMode('detail')}>
              행사 상세로 돌아가기
            </button>
          </div>
        )}
      </div>
    )
  }

  // ---- "문제 제보" 고르기(F11, Figma 390:1582 R2) ----
  if (mode === 'issue-pick') {
    return (
      <div className="detail-scroll">
        {badges}
        <h2 className="t-title detail-title">{localEvent.title}</h2>
        <InfoRows event={localEvent} location={location} compact />

        <div className="issue-pick">
          <h3 className="t-title">어떤 문제인가요?</h3>
          <p className="t-caption issue-pick-desc">보내 주신 내용은 관리자가 확인한 뒤 지도에 반영돼요.</p>

          {/* 겹침 목록(.detail-list-item)과 같은 줄 모양 재사용 — 제목+부제+화살표,
              문제 종류를 고르는 것도 "목록에서 하나 고르기"라는 점에서 같은 패턴. */}
          <ul className="detail-list">
            <li>
              <button
                type="button"
                className="detail-list-item"
                disabled={reportedEnded}
                onClick={() => setMode('confirm-ended')}
              >
                <span className="detail-list-text">
                  <span className="detail-list-name t-body">여기 벌써 끝났어요</span>
                  <span className="detail-list-meta t-caption">
                    {reportedEndedHere
                      ? '종료 제보를 받았어요. 주최 측 확인 전까지는 예정된 행사 정보가 유지돼요.'
                      : '현장에서 끝난 걸 확인했을 때'}
                  </span>
                </span>
                {reportedEnded ? (
                  <span className="t-caption detail-list-done">접수됨</span>
                ) : (
                  <span className="detail-list-chevron" aria-hidden="true">
                    ›
                  </span>
                )}
              </button>
            </li>
            <li>
              <button
                type="button"
                className="detail-list-item"
                disabled={reportedMoved}
                onClick={() => setMode('moved-form')}
              >
                <span className="detail-list-text">
                  <span className="detail-list-name t-body">장소가 바뀌었어요</span>
                  <span className="detail-list-meta t-caption">새 장소를 적어 주세요</span>
                </span>
                {reportedMoved ? (
                  <span className="t-caption detail-list-done">접수됨</span>
                ) : (
                  <span className="detail-list-chevron" aria-hidden="true">
                    ›
                  </span>
                )}
              </button>
            </li>
            <li>
              <button
                type="button"
                className="detail-list-item"
                disabled={reportedWrong}
                onClick={() => setMode('issue-other')}
              >
                <span className="detail-list-text">
                  <span className="detail-list-name t-body">다른 문제</span>
                  <span className="detail-list-meta t-caption">시간·제목이 틀렸거나 그 밖의 문제</span>
                </span>
                {reportedWrong ? (
                  <span className="t-caption detail-list-done">접수됨</span>
                ) : (
                  <span className="detail-list-chevron" aria-hidden="true">
                    ›
                  </span>
                )}
              </button>
            </li>
          </ul>

          <button type="button" className="btn btn--secondary t-button" onClick={() => setMode('detail')}>
            취소
          </button>
        </div>
      </div>
    )
  }

  // ---- "다른 문제" 글로 받기(F11, Figma 390:1674 R3) ----
  if (mode === 'issue-other') {
    return (
      <div className="detail-scroll">
        <button type="button" className="detail-back" onClick={() => setMode('issue-pick')}>
          ← 다른 문제
        </button>
        <h2 className="t-title detail-title">무엇이 틀렸나요?</h2>
        <p className="t-caption issue-other-context">
          이 행사: {localEvent.title} · {formatWhen(localEvent)}
        </p>
        <textarea
          className="t-body moved-input moved-input--note issue-other-input"
          placeholder="예: 시작이 16시가 아니라 17시예요"
          value={issueNote}
          maxLength={500}
          onChange={(e) => setIssueNote(e.target.value)}
          disabled={reporting === 'wrong'}
        />
        <p className="t-caption detail-note">행사 정보와 함께 관리자에게 가요. 답이 필요하면 제보 탭에서 메일을 남겨 주세요.</p>
        <div className="moved-actions">
          <button type="button" className="btn btn--secondary t-button moved-cancel" onClick={() => setMode('issue-pick')}>
            취소
          </button>
          <button
            type="button"
            className="btn btn--primary t-button"
            onClick={handleReportWrong}
            disabled={!issueNote.trim()}
            aria-busy={reporting === 'wrong' || undefined}
          >
            {reporting === 'wrong' && <span className="btn-spinner" aria-hidden="true" />}
            {reporting === 'wrong' ? '보내는 중…' : '보내기'}
          </button>
        </div>
      </div>
    )
  }

  // ---- 상세(20:55) / 종료 제보 확인(229:4273) / 접수 후(229:4503) ----
  const confirming = mode === 'confirm-ended'

  return (
    <>
      <div className="detail-scroll">
        {localEvent.image_url ? (
          <EventPhoto
            src={localEvent.image_url}
            alt={localEvent.title}
            onBack={onBack}
            posterLightboxOpenRef={posterLightboxOpenRef}
          />
        ) : (
          onBack && (
            <button className="detail-back" type="button" onClick={onBack}>
              ← 목록
            </button>
          )
        )}
        {badges}
        <h2 className="t-title detail-title">{localEvent.title}</h2>
        <InfoRows event={localEvent} location={location} distanceLabel={distanceLabel} calendarUrl={calendarUrl} />
      </div>

      <div className={`detail-actions${confirming ? ' detail-actions--confirm' : ''}`}>
        {ended ? (
          <p className="t-caption detail-note">종료된 행사예요.</p>
        ) : confirming ? (
          <div className="detail-confirm">
            <p className="detail-confirm-title">여기 벌써 끝났어요 — 제보할까요?</p>
            <p className="t-caption detail-confirm-desc">
              현장에서 확인한 종료 정보를 알려주세요. 제보 접수는 주최 측의 종료 확인을 뜻하지 않아요.
            </p>
            <div className="detail-confirm-actions">
              <button type="button" className="btn btn--subtle t-button" onClick={() => setMode('detail')}>
                취소
              </button>
              <button type="button" className="btn btn--primary t-button" onClick={handleReportEnded}>
                종료 제보 보내기
              </button>
            </div>
          </div>
        ) : null}

        {/* 하단 버튼 한 줄(F11, 2026-10-25, Figma 390:1570) — 칩 줄+원문 버튼+버튼 줄이던
            2단 구성을 한 줄로. [문제 제보]·[길찾기]는 남은 폭을 반씩(flex: 1), [닫기]는
            72px 고정 — 시트 바깥을 눌러도 닫히니 보조 버튼이라 작게 둠. */}
        <div className="detail-buttons">
          {!ended && !confirming && (
            <button type="button" className="btn btn--secondary t-button detail-issue-btn" onClick={() => setMode('issue-pick')}>
              {reportedEnded && reportedMoved && reportedWrong ? '제보함 ✓' : '문제 제보'}
            </button>
          )}
          {directionsUrl && (
            <a className="btn btn--primary t-button" href={directionsUrl} target="_blank" rel="noreferrer">
              🧭&nbsp;&nbsp;길찾기
            </a>
          )}
          {!confirming && (
            <button type="button" className="btn btn--secondary t-button detail-close" onClick={onClose}>
              닫기
            </button>
          )}
        </div>
      </div>
    </>
  )
}
