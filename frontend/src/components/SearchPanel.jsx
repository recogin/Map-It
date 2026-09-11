import { useEffect, useMemo, useState } from 'react'
import { searchMarkers } from '../api'
import { formatDateRange, formatLocation } from '../eventFormat'
import { distanceTo, formatDistance } from '../geo'

// S4 — 지도 위에 떠 있는 검색창. 입력값이 바뀌면 300ms 디바운스 후
// GET /markers/search?q=... 를 호출해서 결과를 드롭다운으로 보여준다.
//
// me: 내 위치({lat,lng} | null) — 있으면 결과에 거리 표시 + "가까운 순" 토글 가능(§2-4).
const DEBOUNCE_MS = 300

export default function SearchPanel({ onSelect, me }) {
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
          setResults(events)
          setStatus('done')
        })
        .catch(() => setStatus('error'))
    }, DEBOUNCE_MS)

    return () => clearTimeout(timer)
  }, [query])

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
        <input
          className="search-input"
          type="search"
          placeholder="행사 · 건물 · 부스 검색"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {me && (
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

      {query.trim() && (
        <div className="search-results">
          {status === 'searching' && <p className="search-status">검색 중...</p>}
          {status === 'error' && <p className="search-status">검색에 실패했습니다.</p>}
          {status === 'done' && sortedResults.length === 0 && (
            <p className="search-status">검색 결과가 없습니다.</p>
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
                {formatLocation(event) || '위치 미상'} · {formatDateRange(event)}
                {dist != null ? ` · ${formatDistance(dist)}` : ''}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
