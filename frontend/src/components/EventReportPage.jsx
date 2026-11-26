import { useState } from 'react'
import PageHeader from './PageHeader'
import { submitEvent } from '../api'
import { checkNotice, composeSubmission, NOTICE_MAX_LENGTH } from '../noticeCheck'
import { formatKoreanDate } from '../eventFormat'
import { CheckIcon, LinkIcon } from '../icons'

// 행사 제보 — 공지 글이나 링크(F29, 2026-11-26)를 받아 제출 큐에 넣는다.
//   1) notice : 공지 글이나 링크 붙여넣기(칸 하나, 자동 인식)
//   2) extra  : 글에서 날짜나 장소를 못 찾았을 때만 — 빠진 항목만 묻는다(링크만 보낼 땐 건너뜀)
//   3) review : 보낼 내용 확인 + 결과 받을 메일(선택). 링크만 보낼 땐 날짜·장소를
//               접힌 선택 칸으로 받는다(브라우저에서 링크 속 글을 못 읽어 빠졌는지 알 수 없음).
//   4) done   : 접수 안내
// 서버는 제출을 바로 처리하지 않으므로(매시 한 번) "지도에 올라갔다"가 아니라
// "접수됐다"까지만 말한다. 빠진 항목 판단 기준은 noticeCheck.js.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/ // Worker postSubmission과 같은 검사

// 링크 판단 — 공백 없이 http(s)://로 시작하는 한 덩어리가 입력 전체면 링크로만 봄.
const PURE_URL_RE = /^https?:\/\/\S+$/i
const EMBEDDED_URL_RE = /https?:\/\/\S+/i
const isPureUrl = (s) => PURE_URL_RE.test(s)
const firstUrl = (s) => s.match(EMBEDDED_URL_RE)?.[0] || ''
function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '')
  } catch {
    return url
  }
}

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
  const [linkOnly, setLinkOnly] = useState(false) // 입력 전체가 링크였는지(F29)
  const [detectedUrl, setDetectedUrl] = useState('') // 보낼 url(링크 전체 또는 글 속 첫 주소)
  const [extraOpen, setExtraOpen] = useState(false) // 링크만 보낼 때 "날짜·장소 선택" 접힌 칸

  const trimmed = text.trim()
  const liveIsLink = isPureUrl(trimmed)
  const needsExtra = !found.date || !found.place
  const missingDate = !found.date && !date
  const missingPlace = !found.place && !place.trim()
  const emailInvalid = email.trim() !== '' && !EMAIL_RE.test(email.trim())
  const sending = sendState === 'sending'

  // 묻지 않은 항목의 값은 보내지 않는다(글을 고쳐 다시 확인하면 물음이 달라질 수 있다).
  // 링크만 보낼 땐 애초에 필수로 물은 적이 없어 적은 값을 그대로 쓴다.
  const extra = {
    date: linkOnly ? date : found.date ? '' : date,
    time: linkOnly ? time : found.time ? '' : time,
    place: linkOnly ? place : found.place ? '' : place,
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
    if (liveIsLink) {
      // 링크만 — 브라우저에서 속 글을 못 읽어 날짜·장소가 빠졌는지 알 수 없으므로
      // 보완 질문(extra 단계)을 건너뛰고 바로 확인으로 간다.
      setLinkOnly(true)
      setDetectedUrl(trimmed)
      setFound({ date: true, place: true, time: true })
      setShowErrors(false)
      setExtraOpen(false)
      setStep('review')
      return
    }
    setLinkOnly(false)
    setDetectedUrl(firstUrl(trimmed))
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
    // 링크만 보낼 때 적은 값이 없으면 글 없이 url만 보낸다.
    const composed = composeSubmission(linkOnly ? '' : trimmed, extra)
    submitEvent({ text: composed || undefined, url: detectedUrl || undefined, email: email.trim() })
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
    setLinkOnly(false)
    setDetectedUrl('')
    setExtraOpen(false)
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
                {linkOnly
                  ? '링크를 열어 확인한 뒤 보통 1시간 안에 지도에 올라가요.'
                  : '확인을 거쳐 보통 1시간 안에 지도에 올라가요.'}
                {email.trim() && (
                  <>
                    <br />
                    결과는 메일로 알려 드릴게요. ({email.trim()})
                  </>
                )}
              </p>
            </div>
            <p className="t-caption report-note">
              {linkOnly
                ? '링크에서 날짜나 장소를 읽지 못하면 지도에 올라가지 않을 수 있어요. 메일을 남겼다면 결과를 알려 드려요.'
                : '글에서 날짜나 장소를 읽지 못하면 지도에 올라가지 않을 수 있어요.'}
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
              <p>행사 공지 글이나 링크를 붙여넣어 주세요. 날짜와 장소가 들어 있으면 돼요.</p>
              {showErrors && (
                <p className="report-hint-sub report-hint-sub--error" role="alert">
                  공지 글을 입력해 주세요.
                </p>
              )}
            </div>
            <textarea
              className={`report-textarea report-textarea--notice t-body${showErrors ? ' report-textarea--invalid' : ''}`}
              placeholder={
                '예)\nAI 특강 안내\n일시: 10월 12일(월) 16:00~18:00\n장소: 창의학습관(E11) 터만홀\n또는 링크\nhttps://www.instagram.com/p/…'
              }
              value={text}
              maxLength={NOTICE_MAX_LENGTH}
              onChange={(e) => {
                setText(e.target.value)
                if (showErrors) setShowErrors(false)
              }}
              aria-label="행사 공지 글이나 링크"
              aria-invalid={showErrors || undefined}
            />
            {liveIsLink && (
              <div className="report-link-detect">
                <span className="chip chip--mini report-link-pill">
                  <LinkIcon />
                  링크로 보낼게요 · {domainOf(trimmed)}
                </span>
                <p className="t-caption report-field-help">
                  링크 속 글과 이미지는 저희가 열어서 읽어요. 로그인해야 보이는 글은 읽지 못해요.
                </p>
              </div>
            )}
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
                붙여넣은 글에서 {[!found.date && '날짜', !found.place && '장소'].filter(Boolean).join('와 ')}를 못
                찾았어요.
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

            {linkOnly ? (
              <div className="report-summary">
                <p className="t-caption report-summary-label">링크</p>
                <p className="report-link-domain t-body-med">
                  <LinkIcon />
                  {domainOf(detectedUrl)}
                </p>
                <p className="t-body report-summary-text">{detectedUrl}</p>
              </div>
            ) : (
              <div className="report-summary">
                <p className="t-caption report-summary-label">공지 글</p>
                <p className="t-body report-summary-text report-summary-text--clamp">{trimmed}</p>
              </div>
            )}

            {linkOnly ? (
              <div className="report-disclosure">
                <button
                  type="button"
                  className="report-disclosure-toggle t-body"
                  onClick={() => setExtraOpen((open) => !open)}
                  aria-expanded={extraOpen}
                >
                  <span>날짜·장소를 알면 적어 주세요 (선택)</span>
                  <span className={`report-disclosure-chevron${extraOpen ? ' is-open' : ''}`} aria-hidden="true">
                    ⌄
                  </span>
                </button>
                {extraOpen && (
                  <div className="report-disclosure-body">
                    <p className="t-caption report-field-help">
                      이미지만 있는 글이면 저희가 못 읽을 수 있어서, 알면 적어 주시면 정확해져요.
                    </p>
                    <label className="moved-field">
                      <span className="t-caption moved-label">행사 날짜</span>
                      <input
                        type="date"
                        className="t-body moved-input"
                        value={date}
                        min={todayISO()}
                        onChange={(e) => setDate(e.target.value)}
                      />
                    </label>
                    <label className="moved-field">
                      <span className="t-caption moved-label">행사 장소</span>
                      <input
                        type="text"
                        className="t-body moved-input"
                        placeholder="예: 창의학습관(E11) 터만홀"
                        value={place}
                        maxLength={100}
                        onChange={(e) => setPlace(e.target.value)}
                      />
                    </label>
                    <label className="moved-field">
                      <span className="t-caption moved-label">시작 시간</span>
                      <input
                        type="time"
                        className="t-body moved-input"
                        value={time}
                        onChange={(e) => setTime(e.target.value)}
                      />
                    </label>
                  </div>
                )}
              </div>
            ) : (
              extraRows.length > 0 && (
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
              )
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
