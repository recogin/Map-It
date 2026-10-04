import PageHeader from './PageHeader'
import FeedbackSheet from './FeedbackSheet'
import EventReportPage from './EventReportPage'
import { CalendarDaysIcon, CircleAlertIcon } from '../icons'

// 제보 탭 — 먼저 종류를 고르고 각 화면으로 들어간다(사용자 결정, 2026-10-02).
//   행사 제보(event): 공지 원문 → 제출 큐(POST /submissions) → 검토 후 지도에 반영
//   오류 제보(issue): 자유 글 → POST /feedback → admin 페이지에서 확인
// 세 화면을 모두 띄워 두고 hidden으로만 가린다 — 지도에서 건물을 확인하고 돌아오거나
// 종류 선택으로 되돌아가도 쓰던 글이 남는다.
const KINDS = [
  {
    key: 'event',
    title: '행사 제보',
    desc: '지도에 없는 행사를 알려 주세요. 공지 글을 그대로 붙여넣으면 돼요.',
    Icon: CalendarDaysIcon,
  },
  {
    key: 'issue',
    title: '오류 제보',
    desc: '잘못된 장소·시간, 이미 끝난 행사, 쓰면서 불편했던 점을 알려 주세요.',
    Icon: CircleAlertIcon,
  },
]

export default function ReportView({ hidden, kind, onKindChange, onGoMap }) {
  const backToKinds = () => onKindChange(null)
  // 보내기를 마치고 지도로 가면 다음에 제보 탭을 열 때 종류 선택부터 시작한다.
  const finish = () => {
    onKindChange(null)
    onGoMap()
  }

  return (
    <div className="report-view" hidden={hidden}>
      <div className="report-page" hidden={kind !== null}>
        <PageHeader title="제보" />
        <div className="report-body">
          <div className="report-kinds">
            <p className="t-body report-kinds-lead">어떤 내용을 알려 주실 건가요?</p>
            {KINDS.map(({ key, title, desc, Icon }) => (
              <button key={key} type="button" className="report-kind" onClick={() => onKindChange(key)}>
                <span className="report-kind-icon">
                  <Icon />
                </span>
                <span className="report-kind-text">
                  <span className="t-heading report-kind-title">{title}</span>
                  <span className="t-caption report-kind-desc">{desc}</span>
                </span>
                <span className="report-kind-chevron" aria-hidden="true">
                  ›
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <EventReportPage hidden={kind !== 'event'} onBack={backToKinds} onClose={finish} />
      <FeedbackSheet variant="page" hidden={kind !== 'issue'} onBack={backToKinds} onClose={finish} />
    </div>
  )
}
