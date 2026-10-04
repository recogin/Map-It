import { useState } from 'react'
import { sendFeedback } from '../api'
import { CheckIcon } from '../icons'
import PageHeader from './PageHeader'

// 의견/제보 입력 — 2026-10-01 Figma 반영: 빈 값 제출 시 인라인 검증, 전송 전
// 확인 단계, 전송 중/실패(재시도)/성공(요약 카드) 상태를 모두 보여준다.
// variant="modal": 데스크톱 FAB에서 여는 배경 딤 바텀시트(기존 동작 유지).
// variant="page": 모바일 제보 탭의 "오류 제보" 화면(ReportView가 띄운다) — 배경 딤 없음.
// 화면은 Figma Screens "05 일반 제보" 6개 상태를 옮긴 ReportPage가 그리되, 제목은
// 본문 대신 공통 제목 줄(PageHeader)에 둔다(2026-10-02). 상태 로직은 두 variant가 공유한다.
export default function FeedbackSheet({ onClose, onBack, onSent, onError, hidden, variant = 'modal' }) {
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
    return (
      <ReportPage
        step={step}
        message={message}
        trimmed={trimmed}
        showValidation={showValidation}
        onChange={(value) => {
          setMessage(value)
          if (showValidation) setShowValidation(false)
        }}
        onSubmit={handleSubmitClick}
        onEdit={() => setStep('editing')}
        onSend={handleSend}
        onReset={handleReset}
        onBack={() => {
          if (step === 'sending') return
          if (step === 'confirming') setStep('editing')
          onBack?.()
        }}
        onClose={() => {
          handleReset()
          onClose()
        }}
        hidden={hidden}
      />
    )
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

// 모바일 제보 페이지 — Figma Screens "05 일반 제보" 기준.
//   입력 오류 226:12890 / 보내기 전 확인 229:4241 / 전송 중 226:12915 /
//   전송 실패 226:12941 / 전송 성공 229:4471 (입력 기본형은 Components "Mode=Feedback").
// 글자는 tokens.css의 텍스트 스타일(.t-*)만, 버튼은 Button 컴포넌트(.btn)만 쓴다.
function ReportPage({
  step,
  message,
  trimmed,
  showValidation,
  onChange,
  onSubmit,
  onEdit,
  onSend,
  onReset,
  onBack,
  onClose,
  hidden,
}) {
  if (step === 'success') {
    return (
      <div className="report-page" hidden={hidden}>
        <PageHeader title="오류 제보" />
        <div className="report-body">
        <div className="report-done">
          <div className="report-done-intro">
            <span className="report-done-check">
              <CheckIcon />
            </span>
            <p className="t-title">제보 완료. 고마워요!</p>
            <p className="t-body report-done-desc">
              보내주신 의견을 잘 받았어요.
              <br />더 정확한 캠퍼스 지도를 만드는 데 도움이 돼요.
            </p>
          </div>
          <div className="report-summary">
            <p className="t-caption report-summary-label">보낸 제보</p>
            <p className="t-body report-summary-text">{trimmed}</p>
          </div>
          <p className="t-caption report-note">
            제보 내용은 확인 후 반영돼요. 접수만으로 지도 정보가 바로 변경되지는 않아요.
          </p>
          <div className="report-done-actions">
            <button type="button" className="btn btn--primary t-button" onClick={onClose}>
              지도 보기
            </button>
            <button type="button" className="btn btn--secondary t-button" onClick={onReset}>
              추가 제보
            </button>
          </div>
        </div>
        </div>
      </div>
    )
  }

  const sending = step === 'sending'
  const failed = step === 'error'
  const confirming = step === 'confirming'

  return (
    <div className={`report-page${confirming ? ' report-page--confirming' : ''}`} hidden={hidden}>
      <PageHeader title="오류 제보" onBack={onBack} backLabel="제보 종류 선택으로 돌아가기" />
      <div className="report-body">
      <div className="report-form">
        <div className="report-hint t-caption">
          <p>잘못된 장소·시간, 이미 끝난 행사, 쓰면서 불편했던 점을 알려 주세요.</p>
          {showValidation && (
            <p className="report-hint-sub report-hint-sub--error" role="alert">
              내용을 입력해 주세요. 공백만으로는 보낼 수 없어요.
            </p>
          )}
          {(sending || failed) && <p className="report-hint-sub">행사 이름과 확인한 장소를 함께 적어 주세요.</p>}
        </div>

        <textarea
          className={`report-textarea t-body${showValidation ? ' report-textarea--invalid' : ''}`}
          placeholder="예) 10월 7일 동문초청워크숍 장소가 207호가 아니라 1층 로비예요."
          value={message}
          onChange={(e) => onChange(e.target.value)}
          aria-label="오류 제보 내용"
          disabled={sending}
          aria-invalid={showValidation || undefined}
        />

        <button
          type="button"
          className="btn btn--primary t-button"
          onClick={sending ? undefined : onSubmit}
          disabled={showValidation}
          aria-busy={sending || undefined}
        >
          {sending && <span className="btn-spinner" aria-hidden="true" />}
          {sending ? '보내는 중…' : failed ? '다시 보내기' : '보내기'}
        </button>
      </div>

      {(showValidation || sending || failed) && (
        <div className="report-guide t-caption">
          {showValidation && <p>글자나 숫자를 입력하면 보내기가 활성화돼요.</p>}
          {sending && (
            <>
              <p>제보를 보내고 있어요. 완료될 때까지 기다려 주세요.</p>
              <p>전송 중에는 다시 보낼 수 없어요.</p>
            </>
          )}
          {failed && (
            <>
              <p className="report-guide-error" role="alert">
                제보를 보내지 못했어요. 연결 상태를 확인해 주세요.
              </p>
              <p>입력한 내용은 그대로 남아 있어요. 다시 보내도 내용을 새로 쓸 필요 없어요.</p>
            </>
          )}
        </div>
      )}
      </div>

      {confirming && (
        <div className="report-confirm-scrim">
          <div className="report-confirm" role="dialog" aria-modal="true" aria-labelledby="report-confirm-title">
            <p id="report-confirm-title" className="t-title">
              이 내용으로 제보할까요?
            </p>
            <p className="t-caption report-confirm-desc">
              지도 정보를 확인하기 위한 제보예요. 보내주신 내용은 확인 후 반영되며, 지도가 바로 바뀌지는 않아요.
            </p>
            <div className="report-confirm-actions">
              <button type="button" className="btn btn--secondary t-button" onClick={onEdit}>
                수정하기
              </button>
              <button type="button" className="btn btn--primary t-button" onClick={onSend}>
                보내기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
