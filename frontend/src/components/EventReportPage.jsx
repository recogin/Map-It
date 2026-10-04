import { useState } from 'react'
import PageHeader from './PageHeader'
import { submitEvent } from '../api'
import { checkNotice, composeSubmission, NOTICE_MAX_LENGTH } from '../noticeCheck'
import { formatKoreanDate } from '../eventFormat'
import { CheckIcon } from '../icons'

// 행사 제보 — 공지 원문을 받아 제출 큐에 넣는다.
//   1) notice : 공지 글 붙여넣기
//   2) extra  : 글에서 날짜나 장소를 못 찾았을 때만 — 빠진 항목만 묻는다
//   3) review : 보낼 내용 확인 + 결과 받을 메일(선택)
//   4) done   : 접수 안내
// 서버는 제출을 바로 처리하지 않으므로(매시 한 번) "지도에 올라갔다"가 아니라
// "접수됐다"까지만 말한다. 빠진 항목 판단 기준은 noticeCheck.js.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/ // Worker postSubmission과 같은 검사

function todayISO() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export default function EventReportPage({ hidden, onBack, onClose }) {
  const [step, setStep] = useState('notice') // notice | extra | review | done
  const [text, setText] = useState('')
  const [found, setFound] = useState({ date: true, place: true, time: true })
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [place, setPlace] = useState('')
  const [email, setEmail] = useState('')
  const [showErrors, setShowErrors] = useState(false)
  const [sendState, setSendState] = useState('idle') // idle | sending | failed

  const trimmed = text.trim()
  const needsExtra = !found.date || !found.place
  const missingDate = !found.date && !date
  const missingPlace = !found.place && !place.trim()
  const emailInvalid = email.trim() !== '' && !EMAIL_RE.test(email.trim())
  const sending = sendState === 'sending'

  // 묻지 않은 항목의 값은 보내지 않는다(글을 고쳐 다시 확인하면 물음이 달라질 수 있다).
  const extra = {
    date: found.date ? '' : date,
    time: found.time ? '' : time,
    place: found.place ? '' : place,
  }
  const extraRows = [
    extra.date && ['날짜', formatKoreanDate(extra.date)],
    extra.time && ['시간', extra.time],
    extra.place.trim() && ['장소', extra.place.trim()],
  ].filter(Boolean)

  function handleNoticeNext() {
    if (!trimmed) {
      setShowErrors(true)
      return
    }
    const result = checkNotice(trimmed)
    setFound(result)
    setShowErrors(false)
    setStep(!result.date || !result.place ? 'extra' : 'review')
  }

  function handleExtraNext() {
    if (missingDate || missingPlace) {
      setShowErrors(true)
      return
    }
    setShowErrors(false)
    setStep('review')
  }

  function handleSend() {
    if (emailInvalid) {
      setShowErrors(true)
      return
    }
    setSendState('sending')
    submitEvent({ text: composeSubmission(trimmed, extra), email: email.trim() })
      .then(() => {
        setSendState('idle')
        setStep('done')
      })
      .catch(() => setSendState('failed'))
  }

  function handleReset() {
    setText('')
    setDate('')
    setTime('')
    setPlace('')
    setShowErrors(false)
    setSendState('idle')
    setStep('notice')
  }

  function handleBack() {
    if (sending) return
    setShowErrors(false)
    setSendState('idle')
    if (step === 'extra') setStep('notice')
    else if (step === 'review') setStep(needsExtra ? 'extra' : 'notice')
    else onBack()
  }

  if (step === 'done') {
    return (
      <div className="report-page" hidden={hidden}>
        <PageHeader title="행사 제보" />
        <div className="report-body">
          <div className="report-done">
            <div className="report-done-intro">
              <span className="report-done-check">
                <CheckIcon />
              </span>
              <p className="t-title">제보를 접수했어요. 고마워요!</p>
              <p className="t-body report-done-desc">
                확인을 거쳐 보통 1시간 안에 지도에 올라가요.
                {email.trim() && (
                  <>
                    <br />
                    결과는 메일로 알려 드릴게요. ({email.trim()})
                  </>
                )}
              </p>
            </div>
            <p className="t-caption report-note">
              글에서 날짜나 장소를 읽지 못하면 지도에 올라가지 않을 수 있어요.
            </p>
            <div className="report-done-actions">
              <button
                type="button"
                className="btn btn--primary t-button"
                onClick={() => {
                  handleReset()
                  onClose()
                }}
              >
                지도 보기
              </button>
              <button type="button" className="btn btn--secondary t-button" onClick={handleReset}>
                다른 행사 제보
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="report-page" hidden={hidden}>
      <PageHeader
        title="행사 제보"
        onBack={handleBack}
        backLabel={step === 'notice' ? '제보 종류 선택으로 돌아가기' : '이전 단계로 돌아가기'}
      />
      <div className="report-body">
        {step === 'notice' && (
          <div className="report-form">
            <div className="report-hint t-caption">
              <p>행사 공지 글을 그대로 붙여넣어 주세요. 날짜와 장소가 들어 있으면 돼요.</p>
              {showErrors && (
                <p className="report-hint-sub report-hint-sub--error" role="alert">
                  공지 글을 입력해 주세요.
                </p>
              )}
            </div>
            <textarea
              className={`report-textarea report-textarea--notice t-body${showErrors ? ' report-textarea--invalid' : ''}`}
              placeholder={'예)\nAI 특강 안내\n일시: 10월 12일(월) 16:00~18:00\n장소: 창의학습관(E11) 터만홀'}
              value={text}
              maxLength={NOTICE_MAX_LENGTH}
              onChange={(e) => {
                setText(e.target.value)
                if (showErrors) setShowErrors(false)
              }}
              aria-label="행사 공지 글"
              aria-invalid={showErrors || undefined}
            />
            <button type="button" className="btn btn--primary t-button" onClick={handleNoticeNext}>
              다음
            </button>
          </div>
        )}

        {step === 'extra' && (
          <div className="report-form">
            <div className="report-hint t-caption">
              <p className="t-heading report-extra-title">조금만 더 알려 주세요</p>
              <p>
                붙여넣은 글에서 {[!found.date && '날짜', !found.place && '장소'].filter(Boolean).join('와 ')}를 찾지
                못했어요. 이 정보가 있어야 지도에 올릴 수 있어요.
              </p>
            </div>

            {!found.date && (
              <label className="moved-field">
                <span className="t-caption moved-label">행사 날짜</span>
                <input
                  type="date"
                  className={`t-body moved-input${showErrors && missingDate ? ' moved-input--invalid' : ''}`}
                  value={date}
                  min={todayISO()}
                  onChange={(e) => setDate(e.target.value)}
                  aria-invalid={(showErrors && missingDate) || undefined}
                />
                {showErrors && missingDate && (
                  <span className="t-caption report-field-error" role="alert">
                    날짜를 골라 주세요.
                  </span>
                )}
              </label>
            )}

            {!found.place && (
              <label className="moved-field">
                <span className="t-caption moved-label">행사 장소</span>
                <input
                  type="text"
                  className={`t-body moved-input${showErrors && missingPlace ? ' moved-input--invalid' : ''}`}
                  placeholder="예: 창의학습관(E11) 터만홀"
                  value={place}
                  maxLength={100}
                  onChange={(e) => setPlace(e.target.value)}
                  aria-invalid={(showErrors && missingPlace) || undefined}
                />
                {showErrors && missingPlace ? (
                  <span className="t-caption report-field-error" role="alert">
                    장소를 적어 주세요.
                  </span>
                ) : (
                  <span className="t-caption report-field-help">건물 이름이나 건물 번호를 넣으면 정확해요.</span>
                )}
              </label>
            )}

            {!found.time && (
              <label className="moved-field">
                <span className="t-caption moved-label">시작 시간 (선택)</span>
                <input
                  type="time"
                  className="t-body moved-input"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                />
              </label>
            )}

            <button type="button" className="btn btn--primary t-button" onClick={handleExtraNext}>
              다음
            </button>
          </div>
        )}

        {step === 'review' && (
          <div className="report-form">
            <div className="report-hint t-caption">
              <p className="t-heading report-extra-title">이 내용으로 제보할까요?</p>
              <p>확인을 거쳐 지도에 올라가요. 보내자마자 바로 보이지는 않아요.</p>
            </div>

            <div className="report-summary">
              <p className="t-caption report-summary-label">공지 글</p>
              <p className="t-body report-summary-text report-summary-text--clamp">{trimmed}</p>
            </div>

            {extraRows.length > 0 && (
              <div className="report-summary">
                <p className="t-caption report-summary-label">추가로 적은 정보</p>
                <dl className="report-extra-list t-body">
                  {extraRows.map(([label, value]) => (
                    <div key={label} className="report-extra-row">
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            <label className="moved-field">
              <span className="t-caption moved-label">결과 받을 메일 (선택)</span>
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                className={`t-body moved-input${showErrors && emailInvalid ? ' moved-input--invalid' : ''}`}
                placeholder="name@kaist.ac.kr"
                value={email}
                maxLength={200}
                disabled={sending}
                onChange={(e) => {
                  setEmail(e.target.value)
                  if (showErrors) setShowErrors(false)
                }}
                aria-invalid={(showErrors && emailInvalid) || undefined}
              />
              {showErrors && emailInvalid ? (
                <span className="t-caption report-field-error" role="alert">
                  메일 주소를 다시 확인해 주세요.
                </span>
              ) : (
                <span className="t-caption report-field-help">
                  지도에 올라갔는지 메일로 알려 드려요. 이 안내에만 써요.
                </span>
              )}
            </label>

            {sendState === 'failed' && (
              <p className="t-caption report-guide-error" role="alert">
                제보를 보내지 못했어요. 연결 상태를 확인하고 다시 보내 주세요. 적은 내용은 그대로 남아 있어요.
              </p>
            )}

            <button
              type="button"
              className="btn btn--primary t-button"
              onClick={sending ? undefined : handleSend}
              aria-busy={sending || undefined}
            >
              {sending && <span className="btn-spinner" aria-hidden="true" />}
              {sending ? '보내는 중…' : sendState === 'failed' ? '다시 보내기' : '제보 보내기'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
