import { useState } from 'react'
import { sendFeedback } from '../api'

// 지도 우하단 "의견" 버튼에서 여는 바텀시트. docs/FRONTEND_POKA.md §1-4,
// Figma Bottom Sheet / Mode=Feedback 과 1:1.
export default function FeedbackSheet({ onClose, onSent, onError }) {
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)

  function handleSend() {
    const trimmed = message.trim()
    if (!trimmed || sending) return
    setSending(true)
    sendFeedback(trimmed)
      .then(() => {
        onSent()
        onClose()
      })
      .catch((err) => onError(err.message))
      .finally(() => setSending(false))
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <button className="sheet-close" type="button" onClick={onClose} aria-label="닫기">
          ✕
        </button>

        <h2 className="sheet-title">의견 보내기</h2>
        <p className="feedback-hint">지도에 없는 부스, 잘못된 위치·정보 등 무엇이든 알려주세요.</p>

        <textarea
          className="feedback-textarea"
          placeholder="여기에 입력…"
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          autoFocus
        />

        <button
          className="sheet-directions-btn"
          type="button"
          onClick={handleSend}
          disabled={sending || !message.trim()}
        >
          {sending ? '보내는 중...' : '보내기'}
        </button>
      </div>
    </div>
  )
}
