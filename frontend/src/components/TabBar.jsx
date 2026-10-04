import { MapPinIcon, AgendaIcon, FeedbackIcon } from '../icons'

// 하단 탭 내비게이션 — 모바일 전용(데스크톱은 CSS로 숨김, App.css 브레이크포인트).
// 실사용 피드백(카포전 검증, 2026-09-23): 화면 하단이 비어 쏠려 보인다는 지적 →
// 지도/일정/제보를 페이지 단위로 전환하는 구조로 바꿔 하단을 채운다
// (Figma 커뮤니티 "Mobile Apps Prototyping Kit" Tab bar 패턴 참고, 2026-10-01).
// 지도가 기본 화면이라 가운데에 둔다(사용자 결정, 2026-10-02). 처음 열리는 화면은
// 그대로 지도(MapView의 activeView 기본값).
const TABS = [
  { key: 'agenda', label: '일정', Icon: AgendaIcon },
  { key: 'map', label: '지도', Icon: MapPinIcon },
  { key: 'report', label: '제보', Icon: FeedbackIcon },
]

export default function TabBar({ active, onChange }) {
  return (
    <nav className="tab-bar" aria-label="주요 화면 전환">
      {TABS.map(({ key, label, Icon }) => {
        const isActive = active === key
        return (
          <button
            key={key}
            type="button"
            className={`tab-bar-btn${isActive ? ' tab-bar-btn--active' : ''}`}
            onClick={() => onChange(key)}
            aria-current={isActive ? 'page' : undefined}
          >
            <span className="tab-bar-icon-wrap">
              <Icon />
            </span>
            <span className="tab-bar-label">{label}</span>
          </button>
        )
      })}
    </nav>
  )
}
