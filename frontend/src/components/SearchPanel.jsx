import { useEffect, useMemo, useState } from 'react'
import { searchMarkers } from '../api'
import { formatLocation, formatWhen, isEventEnded, isZoneEvent, eventGroupKey } from '../eventFormat'
import { distanceTo, formatDistance } from '../geo'
import { SearchIcon } from '../icons'

// S4 — 지도 위에 떠 있는 검색창. 입력값이 바뀌면 300ms 디바운스 후
// GET /markers/search?q=... 를 호출해서 결과를 드롭다운으로 보여준다.
//
// me: 내 위치({lat,lng} | null) — 있으면 결과에 거리 표시 + "가까운 순" 토글 가능(§2-4).
// onNoResults: 검색 결과가 0건이면 검색어를, 아니면 null을 알린다 — 모바일은 드롭다운
//   대신 지도 가운데 안내 카드(Figma "지도 검색 결과 없음" 226:12626)를 MapView가 그린다.
const DEBOUNCE_MS = 300

export default function SearchPanel({ onSelect, me, onNoResults }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [status, setStatus] = useState('idle') // idle | searching | done | error
  const [nearestFirst, setNearestFirst] = useState(false)

  useEffect(() => {
    const q = query.trim()
    if (!q) {
      setResults([])
      setStatus('idle')
      return
    }

    setStatus('searching')
    const timer = setTimeout(() => {
      searchMarkers(q)
        .then((events) => {
          // 끝난 행사는 검색 결과에서 뺀다(F7) — 서버가 안 줘도 화면에서 한 번 더 거른다.
          // 구간형 행사(F18)는 점마다 안 세고 zone_id당 하나만(spec: "검색에서 구간은
          // 하나로 셈"), 끊어진 구간끼리 event_group_id를 공유하면 그마저 하나로(F23).
          const seenZones = new Set()
          setResults(
            events.filter((e) => !isEventEnded(e)).filter((e) => {
              if (!isZoneEvent(e)) return true
              const key = eventGroupKey(e)
              if (seenZones.has(key)) return false
              seenZones.add(key)
              return true
            }),
          )
          setStatus('done')
        })
        .catch(() => setStatus('error'))
    }, DEBOUNCE_MS)

    return () => clearTimeout(timer)
  }, [query])

  const noResults = status === 'done' && results.length === 0
  useEffect(() => {
    onNoResults?.(noResults ? query.trim() : null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noResults, query])

  const sortedResults = useMemo(() => {
    const withDist = results.map((e) => ({ event: e, dist: distanceTo(me, e) }))
    if (nearestFirst && me) {
      withDist.sort((a, b) => {
        if (a.dist == null) return 1
        if (b.dist == null) return -1
        return a.dist - b.dist
      })
    }
    return withDist
  }, [results, me, nearestFirst])

  function handleSelect(event) {
    setQuery('')
    setResults([])
    setStatus('idle')
    onSelect(event)
  }

  return (
    <div className="search-panel">
      <div className="search-input-row">
        {/* Figma Search Bar(13:10): 필(pill) 안에 돋보기 + 입력. PC는 CSS에서 기존 모양 유지. */}
        <label className="search-field">
          <span className="search-field-icon">
            <SearchIcon />
          </span>
          <input
            className="search-input"
            type="search"
            placeholder="행사 · 건물 검색"
            aria-label="행사 · 건물 검색"
            enterKeyHint="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {/* 한 번에 지우기 — 모바일 브라우저는 검색창 기본 지우기 버튼이 없는 경우가 많다 */}
          {query && (
            <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="검색어 지우기">
              ✕
            </button>
          )}
        </label>
      </div>

      {query.trim() && (
        <div className={`search-results${noResults ? ' search-results--empty' : ''}`}>
          {status === 'searching' && <p className="search-status">검색 중...</p>}
          {status === 'error' && <p className="search-status">검색에 실패했습니다.</p>}
          {status === 'done' && sortedResults.length === 0 && (
            <p className="search-status">검색 결과가 없습니다.</p>
          )}
          {/* 정렬은 결과가 있을 때 결과 바로 위에 둔다 — 영향을 받는 목록 가까이에 */}
          {status === 'done' && sortedResults.length > 0 && (
            <div className="search-results-head">
              <span className="t-caption">결과 {sortedResults.length}건</span>
              {me && sortedResults.length > 1 && (
                <button
                  type="button"
                  className={`search-sort-toggle${nearestFirst ? ' is-active' : ''}`}
                  onClick={() => setNearestFirst((v) => !v)}
                  aria-pressed={nearestFirst}
                >
                  가까운 순
                </button>
              )}
            </div>
          )}
          {sortedResults.map(({ event, dist }) => (
            <button
              key={event.id}
              type="button"
              className="search-result-item"
              onClick={() => handleSelect(event)}
            >
              <span className="search-result-title">{event.title}</span>
              <span className="search-result-meta">
                {formatLocation(event) || '위치 미상'} · {formatWhen(event)}
                {dist != null ? ` · ${formatDistance(dist)}` : ''}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
