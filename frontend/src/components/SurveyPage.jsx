import { useEffect, useState } from 'react'
import { submitSusSurvey } from '../api'

// /survey — SUS(System Usability Scale) 표준 10문항 현장 설문. 3주차 수업
// 피드백("표준 도구 기반으로 설문하라") 반영, 카포전(9/18~19) 전날 급하게
// 요청받음(2026-09-17, 백엔드). 지도 앱과 분리된 별도 경로, 로그인 불필요,
// 디자인은 기존 토큰만 재사용 — 시간이 없어서 화려하게 안 만듦.
//
// 문항 순서는 SUS 설계 의도(홀수=긍정, 짝수=부정 문항 교대)라 바꾸지 말 것.
const QUESTIONS = [
  'Map-It을 앞으로도 자주 사용하고 싶다.',
  'Map-It이 불필요하게 복잡하다고 느꼈다.',
  'Map-It은 사용하기 쉬웠다.',
  'Map-It을 사용하려면 기술적인 도움이 필요할 것 같다.',
  'Map-It의 여러 기능들이 잘 통합되어 있다고 느꼈다.',
  'Map-It 안에서 일관성이 없다고 느낀 부분이 많았다.',
  '대부분의 사람들이 Map-It 사용법을 금방 배울 수 있을 것 같다.',
  'Map-It을 사용하는 게 번거롭게 느껴졌다.',
  'Map-It을 사용하면서 자신 있게 이용할 수 있었다.',
  'Map-It을 사용하기 전에 알아야 할 것들이 많았다.',
]

const SCALE = [1, 2, 3, 4, 5]

export default function SurveyPage() {
  const [answers, setAnswers] = useState(() => Array(QUESTIONS.length).fill(null))
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  // SPA 공통 index.html <title>("Map-It · 카포전")이 지도 화면이랑 똑같아서
  // 헷갈린다는 피드백(2026-09-17) — 이 페이지에서만 탭 제목을 따로 바꾼다.
  useEffect(() => {
    document.title = '카포전 설문조사'
  }, [])

  const allAnswered = answers.every((a) => a != null)

  function setAnswer(i, value) {
    setAnswers((prev) => {
      const next = [...prev]
      next[i] = value
      return next
    })
  }

  function handleSubmit(e) {
    e.preventDefault()
    if (!allAnswered || submitting) return
    setSubmitting(true)
    setError('')
    const payload = {}
    answers.forEach((a, i) => {
      payload[`q${i + 1}`] = a
    })
    if (comment.trim()) payload.comment = comment.trim()

    submitSusSurvey(payload)
      .then(() => setDone(true))
      .catch((err) => setError(err.message))
      .finally(() => setSubmitting(false))
  }

  if (done) {
    return (
      <div className="survey-page survey-page--done">
        <div className="survey-card">
          <p className="t-title">감사합니다!</p>
          <p className="t-body survey-done-text">소중한 의견이 잘 접수됐어요. 카포전 즐겁게 보내세요 🌱</p>
        </div>
      </div>
    )
  }

  return (
    <div className="survey-page">
      <form className="survey-card" onSubmit={handleSubmit}>
        <p className="t-title">Map-It 사용성 설문</p>
        <p className="t-body survey-intro">
          각 문항에 얼마나 동의하시는지 1(전혀 동의하지 않음)~5(매우 동의함) 중 하나를 골라주세요.
        </p>

        {QUESTIONS.map((q, i) => (
          <div key={i} className="survey-question">
            <p className="survey-question-text">
              {i + 1}. {q}
            </p>
            <div className="survey-scale">
              {SCALE.map((v) => (
                <button
                  key={v}
                  type="button"
                  className={`survey-scale-btn${answers[i] === v ? ' survey-scale-btn--active' : ''}`}
                  onClick={() => setAnswer(i, v)}
                  aria-label={`${v}점`}
                >
                  {v}
                </button>
              ))}
            </div>
            <div className="survey-scale-labels">
              <span>전혀 동의 안 함</span>
              <span>매우 동의함</span>
            </div>
          </div>
        ))}

        <div className="survey-question">
          <p className="survey-question-text">하고 싶은 말이 있다면 자유롭게 남겨주세요 (선택)</p>
          <textarea
            className="survey-comment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={3}
            placeholder="의견을 적어주세요"
          />
        </div>

        {error && <p className="survey-error">{error}</p>}

        <button className="survey-submit-btn" type="submit" disabled={!allAnswered || submitting}>
          {submitting ? '제출 중...' : '제출하기'}
        </button>
        {!allAnswered && <p className="survey-hint">모든 문항에 답해주셔야 제출할 수 있어요.</p>}
      </form>
    </div>
  )
}
