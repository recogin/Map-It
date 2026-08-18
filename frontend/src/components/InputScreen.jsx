import { useState } from 'react'
import { analyze } from '../api'

// S1 — 공지 입력 화면. Day 5에서 KAIST 세미나 캘린더는 URL이 팝업이라
// 애초에 못 읽는다는 걸 발견해서(docs/PROJECT_LOG.md 4절), 텍스트 붙여넣기를
// 기본 탭으로 두고 URL은 보조 탭으로만 남긴다.
const TABS = [
  { id: 'text', label: '텍스트 붙여넣기' },
  { id: 'url', label: 'URL' },
]

export default function InputScreen({ onBack, onAnalyzed }) {
  const [activeTab, setActiveTab] = useState('text')
  const [text, setText] = useState('')
  const [url, setUrl] = useState('')
  const [status, setStatus] = useState('idle') // idle | submitting | success | error
  const [errorMessage, setErrorMessage] = useState('')
  const [savedEvents, setSavedEvents] = useState([])

  const value = activeTab === 'text' ? text : url
  const canSubmit = value.trim().length > 0 && status !== 'submitting'

  async function handleSubmit(e) {
    e.preventDefault()
    if (!canSubmit) return

    setStatus('submitting')
    setErrorMessage('')
    try {
      const events = await analyze(
        activeTab === 'text' ? { text } : { url }
      )
      setSavedEvents(events)
      setStatus('success')
    } catch (err) {
      setErrorMessage(err.message)
      setStatus('error')
    }
  }

  if (status === 'success') {
    return (
      <div className="input-screen">
        <p className="input-success-title">{savedEvents.length}개 행사를 지도에 등록했어요.</p>
        <ul className="input-success-list">
          {savedEvents.map((ev) => (
            <li key={ev.id ?? ev.title}>
              {ev.title} · {ev.date_start}
              {ev.building_name ? ` · ${ev.building_name}` : ''}
            </li>
          ))}
        </ul>
        <button className="demo-btn" onClick={() => onAnalyzed(savedEvents)}>
          지도에서 보기
        </button>
      </div>
    )
  }

  return (
    <div className="input-screen">
      <button className="input-back-btn" onClick={onBack} type="button">
        ← 지도로 돌아가기
      </button>

      <div className="input-tabs">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`input-tab ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="input-form">
        {activeTab === 'text' ? (
          <textarea
            className="input-textarea"
            placeholder="공지 본문을 그대로 붙여넣으세요 (날짜/시간/장소가 포함된 부분이면 충분합니다)"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={10}
          />
        ) : (
          <input
            className="input-text"
            type="url"
            placeholder="https://..."
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        )}

        {status === 'error' && <p className="input-error">{errorMessage}</p>}

        <button className="demo-btn" type="submit" disabled={!canSubmit}>
          {status === 'submitting' ? '분석 중...' : '등록하기'}
        </button>
      </form>
    </div>
  )
}
