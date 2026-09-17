import { useEffect, useState } from 'react'
import { submitSusSurvey } from '../api'

// /survey — SUS(System Usability Scale) + Raw NASA-TLX 현장 설문. 3주차 수업
// 피드백("표준 도구 기반으로 설문하라") 반영, 카포전(9/18~19) 전야제부터 배포.
// v6(2026-09-17) — 지인 대상 별도 경로를 없애고 방문자 전원이 이 페이지 하나로
// 통합(소속 문항으로 세그멘테이션). 근거·출처·채점법은 docs/SURVEY_INSTRUMENT.md,
// 운영 스펙은 docs/FIELD_SURVEY.md §2 참고.
//
// 문항 순서는 SUS 설계 의도(홀수=긍정, 짝수=부정 문항 교대)라 바꾸지 말 것.
const SUS_QUESTIONS = [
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

const SUS_SCALE = [1, 2, 3, 4, 5]

const AFFILIATIONS = [
  { value: 'kaist_undergrad', label: 'KAIST 학부생' },
  { value: 'kaist_grad', label: 'KAIST 대학원생' },
  { value: 'postech_undergrad', label: '포스텍 학부생' },
  { value: 'postech_grad', label: '포스텍 대학원생' },
  { value: 'staff', label: '교직원' },
  { value: 'visitor', label: '기타 방문자' },
]

// Raw NASA-TLX 6문항, 0~100. 채점(Performance 역방향 포함)은 서버에서 처리 —
// 프론트는 문항에 표시된 척도 그대로의 원점수만 보내면 된다(백엔드 확인,
// 2026-09-17). "수행 성과" 항목의 척도 방향은 docs/FIELD_SURVEY.md §2 원문 그대로.
const TLX_QUESTIONS = [
  {
    key: 'tlx_mental',
    text: '생각하고 찾아야 할 게 얼마나 많았나요?',
    low: '전혀 안 힘듦',
    high: '매우 힘듦',
  },
  {
    key: 'tlx_physical',
    text: '스크롤·탭 같은 조작이 얼마나 필요했나요?',
    low: '전혀 안 필요',
    high: '매우 많이 필요',
  },
  {
    key: 'tlx_temporal',
    text: '시간에 쫓기는 느낌이 있었나요?',
    low: '전혀 없음',
    high: '매우 많음',
  },
  {
    // 척도 방향 주의: 다른 5개 항목과 달리 "높은 원점수 = 좋은 성과"다. 서버
    // 채점 공식이 (100 − 원점수)로 뒤집어서 부담도 방향으로 합산하기 때문에,
    // 여기서 방향을 반대로 라벨링하면 뒤집었을 때 결과가 정반대로 나온다
    // (백엔드 확인, 2026-09-17 — docs/FIELD_SURVEY.md 문항 텍스트가 반대로
    // 적혀 있던 걸 여기서 바로잡음).
    key: 'tlx_performance',
    text: '원하는 걸 찾는 데 얼마나 성공적이었나요?',
    low: '매우 실패',
    high: '매우 성공',
  },
  {
    key: 'tlx_effort',
    text: '그만큼 하려고 얼마나 애써야 했나요?',
    low: '전혀 안 애씀',
    high: '매우 많이 애씀',
  },
  {
    key: 'tlx_frustration',
    text: '답답하거나 짜증났나요, 편안했나요?',
    low: '매우 편안',
    high: '매우 답답',
  },
]

const TLX_DEFAULT = 50

export default function SurveyPage() {
  const [affiliation, setAffiliation] = useState(null)
  const [susAnswers, setSusAnswers] = useState(() => Array(SUS_QUESTIONS.length).fill(null))
  const [tlxAnswers, setTlxAnswers] = useState(() =>
    Object.fromEntries(TLX_QUESTIONS.map((q) => [q.key, TLX_DEFAULT])),
  )
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  // SPA 공통 index.html <title>("Map-It · 카포전")이 지도 화면이랑 똑같아서
  // 헷갈린다는 피드백(2026-09-17) — 이 페이지에서만 탭 제목을 따로 바꾼다.
  useEffect(() => {
    document.title = '카포전 설문조사'
  }, [])

  const allAnswered = affiliation != null && susAnswers.every((a) => a != null)

  function setSusAnswer(i, value) {
    setSusAnswers((prev) => {
      const next = [...prev]
      next[i] = value
      return next
    })
  }

  function setTlxAnswer(key, value) {
    setTlxAnswers((prev) => ({ ...prev, [key]: value }))
  }

  function handleSubmit(e) {
    e.preventDefault()
    if (!allAnswered || submitting) return
    setSubmitting(true)
    setError('')
    const payload = { affiliation, ...tlxAnswers }
    susAnswers.forEach((a, i) => {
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
          Map-It은 카포전 경기·행사·부스 위치를 지도에서 바로 찾아주는 학생 프로젝트예요. 방금
          둘러보신(또는 둘러보실) 경험을 바탕으로 아래 몇 가지만 답해주시면 다음 개발에 바로
          반영됩니다. 약 2~3분, 응답은 익명으로 처리됩니다.
        </p>

        <p className="survey-section-title">소속</p>
        <div className="survey-question">
          <div className="survey-affiliation">
            {AFFILIATIONS.map((a) => (
              <button
                key={a.value}
                type="button"
                className={`survey-affiliation-btn${affiliation === a.value ? ' survey-affiliation-btn--active' : ''}`}
                onClick={() => setAffiliation(a.value)}
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>

        <p className="survey-section-title">사용성 — Map-It 전반에 대한 생각</p>
        <p className="t-body survey-intro">
          각 문항에 얼마나 동의하시는지 1(전혀 동의하지 않음)~5(매우 동의함) 중 하나를 골라주세요.
        </p>

        {SUS_QUESTIONS.map((q, i) => (
          <div key={i} className="survey-question">
            <p className="survey-question-text">
              {i + 1}. {q}
            </p>
            <div className="survey-scale">
              {SUS_SCALE.map((v) => (
                <button
                  key={v}
                  type="button"
                  className={`survey-scale-btn${susAnswers[i] === v ? ' survey-scale-btn--active' : ''}`}
                  onClick={() => setSusAnswer(i, v)}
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

        <p className="survey-section-title">사용 경험 — 방금 느낀 정도</p>
        <p className="t-body survey-intro">
          혹시 방금 특정 경기나 부스를 찾아보셨다면 그 경험을 떠올리며, 그냥 둘러보신 경우라면
          지도를 살펴본 전반적인 경험을 기준으로 답해주세요.
        </p>

        {TLX_QUESTIONS.map((q) => (
          <div key={q.key} className="survey-question">
            <p className="survey-question-text">{q.text}</p>
            <input
              type="range"
              className="survey-slider"
              min={0}
              max={100}
              step={1}
              value={tlxAnswers[q.key]}
              onChange={(e) => setTlxAnswer(q.key, Number(e.target.value))}
            />
            <div className="survey-scale-labels">
              <span>{q.low}</span>
              <span className="survey-slider-value">{tlxAnswers[q.key]}</span>
              <span>{q.high}</span>
            </div>
          </div>
        ))}

        <div className="survey-question">
          <p className="survey-question-text">
            아쉬웠던 점, 헷갈렸던 점, 이 지도에 더 있으면 좋겠는 정보가 있다면 자유롭게 적어주세요
            (선택)
          </p>
          <textarea
            className="survey-comment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={3}
            placeholder="여기에 적어주세요"
          />
        </div>

        {error && <p className="survey-error">{error}</p>}

        <button className="survey-submit-btn" type="submit" disabled={!allAnswered || submitting}>
          {submitting ? '제출 중...' : '제출하기'}
        </button>
        {!allAnswered && <p className="survey-hint">소속과 모든 사용성 문항에 답해주셔야 제출할 수 있어요.</p>}
      </form>
    </div>
  )
}
