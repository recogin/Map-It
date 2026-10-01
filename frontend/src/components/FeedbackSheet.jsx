import { useState } from 'react'
import { sendFeedback } from '../api'

// 의견/제보 입력 — 2026-10-01 Figma 반영: 빈 값 제출 시 인라인 검증, 전송 전
// 확인 단계, 전송 중/실패(재시도)/성공(요약 카드) 상태를 모두 보여준다.
// variant="modal": 데스크톱 FAB에서 여는 배경 딤 바텀시트(기존 동작 유지).
// variant="page": 모바일 하단 탭(TabBar "제보")에서 여는 전체 페이지 — 배경 딤 없음,
// 닫기(✕) 없이 탭 전환으로만 나간다.
export default function FeedbackSheet({ onClose, onSent, onError, variant = 'modal' }) {
  const [message, setMessage] = useState('')
  const [step, setStep] = useState('editing') // editing | confirming | sending | success | error
  const [showValidation, setShowValidation] = useState(false)

  const trimmed = message.trim()

  function handleSubmitClick() {
    if (!trimmed) {
      setShowValidation(true)
      return
    }
    setStep('confirming')
  }

  function handleSend() {
    setStep('sending')
    sendFeedback(trimmed)
      .then(() => {
        setStep('success')
        onSent?.('의견을 보냈어요. 고마워요!')
      })
      .catch((err) => {
        setStep('error')
        onError?.(err.message)
      })
  }

  function handleReset() {
    setMessage('')
    setShowValidation(false)
    setStep('editing')
  }

  const body = (
    <>
      {step !== 'success' && (
        <>
          <h2 className="sheet-title">의견 보내기</h2>
          <p className="feedback-hint">지도에 없는 행사, 잘못된 위치·정보 등 무엇이든 알려주세요.</p>

          <textarea
            className={`feedback-textarea${showValidation ? ' feedback-textarea--invalid' : ''}`}
            placeholder="여기에 입력…"
            rows={4}
            value={message}
            onChange={(e) => {
              setMessage(e.target.value)
              if (showValidation) setShowValidation(false)
            }}
            disabled={step === 'sending'}
            autoFocus={variant === 'modal'}
          />
          {showValidation && (
            <p className="feedback-validation">내용을 입력해 주세요. 공백만으로는 보낼 수 없어요.</p>
          )}
          {step === 'error' && (
            <p className="feedback-validation">제보 전송에 실패했어요. 연결 상태를 확인해 주세요.</p>
          )}

          <button
            className="sheet-directions-btn"
            type="button"
            onClick={handleSubmitClick}
            disabled={step === 'sending'}
          >
            {step === 'sending' ? '보내는 중...' : step === 'error' ? '다시 보내기' : '보내기'}
          </button>

          {step === 'confirming' && (
            <div className="feedback-confirm">
              <p className="feedback-confirm-title">이 내용으로 제보할까요?</p>
              <p className="feedback-confirm-hint">
                지도 정보를 확인하기 위한 제보예요. 보내주신 내용은 확인 후
                반영되며, 지금은 바로 바뀌지는 않아요.
              </p>
              <div className="feedback-confirm-actions">
                <button type="button" className="feedback-confirm-edit" onClick={() => setStep('editing')}>
                  수정하기
                </button>
                <button type="button" className="feedback-confirm-send" onClick={handleSend}>
                  보내기
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {step === 'success' && (
        <div className="feedback-success">
          <span className="feedback-success-check">✓</span>
          <h2 className="sheet-title">제보 완료, 고마워요!</h2>
          <p className="feedback-hint">보내주신 의견을 잘 받았어요. 더 정확한 지도를 만드는 데 도움이 돼요.</p>
          <div className="feedback-success-summary">
            <p className="feedback-success-summary-label">보낸 의견</p>
            <p className="feedback-success-summary-text">{trimmed}</p>
          </div>
          <button type="button" className="sheet-directions-btn" onClick={onClose}>
            지도 보기
          </button>
          <button type="button" className="feedback-confirm-edit" onClick={handleReset}>
            추가 제보
          </button>
        </div>
      )}
    </>
  )

  if (variant === 'page') {
    return <div className="report-page">{body}</div>
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <button className="sheet-close" type="button" onClick={onClose} aria-label="닫기">
          ✕
        </button>
        {body}
      </div>
    </div>
  )
}
