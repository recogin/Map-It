import { useEffect, useState } from 'react'
import { searchMarkers } from '../api'
import { formatDateRange, formatLocation } from '../eventFormat'

// S4 — 지도 위에 떠 있는 검색창. 입력값이 바뀌면 300ms 디바운스 후
// GET /markers/search?q=... 를 호출해서 결과를 드롭다운으로 보여준다.
const DEBOUNCE_MS = 300

export default function SearchPanel({ onSelect }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [status, setStatus] = useState('idle') // idle | searching | done | error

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

  function handleSelect(event) {
    setQuery('')
    setResults([])
    setStatus('idle')
    onSelect(event)
  }

  return (
    <div className="search-panel">
      <input
        className="search-input"
        type="search"
        placeholder="행사, 건물, 호실 검색"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      {query.trim() && (
        <div className="search-results">
          {status === 'searching' && <p className="search-status">검색 중...</p>}
          {status === 'error' && <p className="search-status">검색에 실패했습니다.</p>}
          {status === 'done' && results.length === 0 && (
            <p className="search-status">검색 결과가 없습니다.</p>
          )}
          {results.map((event) => (
            <button
              key={event.id}
              type="button"
              className="search-result-item"
              onClick={() => handleSelect(event)}
            >
              <span className="search-result-title">{event.title}</span>
              <span className="search-result-meta">
                {formatLocation(event) || '위치 미상'} · {formatDateRange(event)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
