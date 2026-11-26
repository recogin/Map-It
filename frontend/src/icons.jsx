// frontend/src/icons.jsx
// 지도 컨트롤 버튼용 인라인 SVG 아이콘. Figma Map Control Button 컴포넌트와 동일한 형태
// (크로스헤어 / 말풍선) — 새 파일 추가 없이 버튼 색(currentColor)을 그대로 물려받는다.

import { CATEGORY_PATHS } from './eventFormat'

export function LocationIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <circle cx="12" cy="12" r="3" fill="currentColor" />
      <circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
      <line x1="12" y1="1" x2="12" y2="5" stroke="currentColor" strokeWidth="2" />
      <line x1="12" y1="19" x2="12" y2="23" stroke="currentColor" strokeWidth="2" />
      <line x1="1" y1="12" x2="5" y2="12" stroke="currentColor" strokeWidth="2" />
      <line x1="19" y1="12" x2="23" y2="12" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}

export function FeedbackIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <rect x="3" y="5" width="18" height="13" rx="4" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="8.5" cy="11.5" r="1" fill="currentColor" />
      <circle cx="12" cy="11.5" r="1" fill="currentColor" />
      <circle cx="15.5" cy="11.5" r="1" fill="currentColor" />
      <path d="M8 18 L8 22 L12 18 Z" fill="currentColor" />
    </svg>
  )
}

export function MapPinIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        d="M12 22s7-7.58 7-12.5A7 7 0 0 0 5 9.5C5 14.42 12 22 12 22Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="9.5" r="2.5" fill="currentColor" />
    </svg>
  )
}

export function AgendaIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <line x1="3" y1="10" x2="21" y2="10" stroke="currentColor" strokeWidth="2" />
      <line x1="8" y1="2.5" x2="8" y2="6.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <line x1="16" y1="2.5" x2="16" y2="6.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

// 지도 컨트롤 "새로고침" 버튼(전체 새로고침, 2026-10-17 피드백) — 흔한 두 화살표 순환 모양.
export function RefreshIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        d="M4 12a8 8 0 0 1 13.66-5.66M20 12a8 8 0 0 1-13.66 5.66"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M17 3v5h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M7 21v-5h5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function AddIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <line x1="12" y1="5" x2="12" y2="19" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="5" y1="12" x2="19" y2="12" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}

// ---- Figma에서 내보낸 원본 아이콘(경로 그대로, 색만 currentColor) — 2026-10-02 ----
// 모양을 고치지 말 것. 바뀌면 Figma 노드에서 다시 내보낼 것.

// Search Bar(13:10)의 돋보기 글리프. 11×11.
export function SearchIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 11 11" fill="none" aria-hidden="true">
      <path
        d="M1.188 10.242L-4.88013e-06 8.964L2.196 6.786C1.932 6.426 1.734 6.042 1.602 5.634C1.482 5.214 1.422 4.776 1.422 4.32C1.422 3.528 1.614 2.808 1.998 2.16C2.382 1.512 2.904 0.990001 3.564 0.594C4.224 0.198001 4.944 5.96046e-07 5.724 5.96046e-07C6.516 5.96046e-07 7.236 0.198001 7.884 0.594C8.532 0.978001 9.054 1.5 9.45 2.16C9.846 2.808 10.044 3.528 10.044 4.32C10.044 5.1 9.846 5.82 9.45 6.48C9.054 7.128 8.532 7.65 7.884 8.046C7.236 8.43 6.516 8.622 5.724 8.622C5.304 8.622 4.908 8.574 4.536 8.478C4.164 8.37 3.81 8.208 3.474 7.992L1.188 10.242ZM5.724 6.786C6.168 6.786 6.576 6.678 6.948 6.462C7.332 6.246 7.632 5.952 7.848 5.58C8.076 5.196 8.19 4.776 8.19 4.32C8.19 3.864 8.076 3.45 7.848 3.078C7.632 2.694 7.338 2.394 6.966 2.178C6.594 1.962 6.18 1.854 5.724 1.854C5.268 1.854 4.848 1.962 4.464 2.178C4.092 2.394 3.798 2.694 3.582 3.078C3.366 3.45 3.258 3.864 3.258 4.32C3.258 4.776 3.366 5.196 3.582 5.58C3.798 5.952 4.092 6.246 4.464 6.462C4.848 6.678 5.268 6.786 5.724 6.786Z"
        fill="currentColor"
      />
    </svg>
  )
}

// 제보 전송 성공(229:4709) 체크. 28×28.
export function CheckIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <path d="M23.3323 7L10.5002 19.8324L4.66748 13.9995" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}

// 일정 없음(226:13167) 달력. 28×28.
export function CalendarDaysIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <path
        d="M9.33333 2.33252V6.99956M18.6667 2.33252V6.99956M3.5 11.6666H24.5M9.33333 16.3336H9.345M14 16.3336H14.0117M18.6667 16.3336H18.6783M9.33333 21.0007H9.345M14 21.0007H14.0117M18.6667 21.0007H18.6783M5.83333 4.66604H22.1667C23.4553 4.66604 24.5 5.71079 24.5 6.99956V23.3342C24.5 24.623 23.4553 25.6677 22.1667 25.6677H5.83333C4.54467 25.6677 3.5 24.623 3.5 23.3342V6.99956C3.5 5.71079 4.54467 4.66604 5.83333 4.66604Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  )
}

// 일정 불러오기 실패(226:13170) 경고. 28×28.
export function CircleAlertIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <path
        d="M14 9.33308V14.0001M14 18.6672H14.0117M25.6676 14.0001C25.6676 20.444 20.4438 25.6677 14 25.6677C7.55616 25.6677 2.3324 20.444 2.3324 14.0001C2.3324 7.55628 7.55616 2.33252 14 2.33252C20.4438 2.33252 25.6676 7.55628 25.6676 14.0001Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  )
}

// 일정 로딩(226:12774) 스피너 호. 24×24 칸에 선 두께만큼 바깥으로 그려진다.
export function SpinnerArcIcon() {
  return (
    <svg width="27" height="27" viewBox="0 0 27 27" fill="none" aria-hidden="true">
      <path
        d="M25.25 13.25C25.25 10.8766 24.5462 8.55655 23.2276 6.58316C21.9091 4.60977 20.0349 3.0717 17.8422 2.16345C15.6495 1.2552 13.2367 1.01756 10.9089 1.48058C8.58115 1.9436 6.44295 3.08649 4.76472 4.76472C3.08649 6.44295 1.9436 8.58115 1.48058 10.9089C1.01756 13.2367 1.2552 15.6495 2.16345 17.8422C3.0717 20.0349 4.60977 21.9091 6.58316 23.2276C8.55655 24.5462 10.8766 25.25 13.25 25.25"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  )
}

// 지도 검색 결과 없음(226:13161). 28×28.
export function SearchXIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <path
        d="M15.75 9.91667L9.91667 15.75M9.91667 9.91667L15.75 15.75M24.5002 24.5002L19.4836 19.4836M22.1667 12.8333C22.1667 17.988 17.988 22.1667 12.8333 22.1667C7.67868 22.1667 3.5 17.988 3.5 12.8333C3.5 7.67868 7.67868 3.5 12.8333 3.5C17.988 3.5 22.1667 7.67868 22.1667 12.8333Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  )
}

// 화면 제목 줄의 뒤로 가기. Figma에 없는 아이콘 — 같은 선 굵기(1.6~2)로 직접 그림(2026-10-02).
export function ChevronLeftIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M15 5L8 12L15 19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

// F29(2026-11-26) 행사 제보 링크 인식 표시(Figma 452:2397). 13×13, 원본 stroke #0E8A4C는
// currentColor로 바꿔 알약 색을 그대로 물려받게 했다.
export function LinkIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true">
      <path
        d="M5.05001 7.04922C5.85001 8.04922 7.45001 8.24922 8.45001 7.24922L10.65 5.04922C11.65 4.04922 11.65 2.44922 10.65 1.44922C9.65001 0.449219 8.05001 0.449219 7.05001 1.44922L6.25001 2.24922M7.05001 5.04922C6.25001 4.04922 4.65001 3.84922 3.65001 4.84922L1.45001 7.04922C0.450012 8.04922 0.450012 9.64922 1.45001 10.6492C2.45001 11.6492 4.05001 11.6492 5.05001 10.6492L5.85001 9.84922"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  )
}

// F21(2026-10-25) 분류 칩 줄 — 필터 아이콘(Figma 376:1314). 원본은 fill="#121417"
// 고정이라 currentColor로 바꿔서 칩이 켜졌을 때 초록으로 같이 바뀌게 했다.
export function FilterIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <rect x="1" y="2.2" width="12" height="1.6" rx="0.8" fill="currentColor" />
      <path
        d="M9.3 3C9.3 3.71797 8.71797 4.3 8 4.3C7.28203 4.3 6.7 3.71797 6.7 3C6.7 2.28203 7.28203 1.7 8 1.7C8.71797 1.7 9.3 2.28203 9.3 3Z"
        fill="white"
        strokeWidth="1.4"
        stroke="currentColor"
      />
      <rect x="1" y="6.2" width="12" height="1.6" rx="0.8" fill="currentColor" />
      <path
        d="M4.3 7C4.3 7.71797 3.71797 8.3 3 8.3C2.28203 8.3 1.7 7.71797 1.7 7C1.7 6.28203 2.28203 5.7 3 5.7C3.71797 5.7 4.3 6.28203 4.3 7Z"
        fill="white"
        strokeWidth="1.4"
        stroke="currentColor"
      />
      <rect x="1" y="10.2" width="12" height="1.6" rx="0.8" fill="currentColor" />
      <path
        d="M10.3 11C10.3 11.718 9.71797 12.3 9 12.3C8.28203 12.3 7.7 11.718 7.7 11C7.7 10.282 8.28203 9.7 9 9.7C9.71797 9.7 10.3 10.282 10.3 11Z"
        fill="white"
        strokeWidth="1.4"
        stroke="currentColor"
      />
    </svg>
  )
}

// F21 식사·간식 그릇 아이콘(Figma 379:1381) — 칩·핀·딱지 전부 이 모양 재사용, fill만
// 상황별로(흰 점 자리는 흰색, 날짜 꼬리표·딱지는 초록, 칩은 currentColor) 바꿔 쓴다.
export function FoodIcon({ fill = 'currentColor' }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M1 7H13C13 10.3 10.3 13 7 13C3.7 13 1 10.3 1 7Z" fill={fill} stroke={fill} />
      <path
        d="M4.5 5C3.5 4 5.5 3 4.5 1.5M7.5 5C6.5 4 8.5 3 7.5 1.5M10.5 5C9.5 4 11.5 3 10.5 1.5"
        strokeWidth="1.2"
        strokeLinecap="round"
        stroke={fill}
      />
    </svg>
  )
}

// 분류별 아이콘(F22, 2026-10-28, Figma 408:1526) — 상세 시트 분류 딱지·핀 안내 팝업에서
// 씀(지도 핀 자체는 el.innerHTML 문자열 조립 경로라 MapView.jsx categoryGlyph가 따로 맡음,
// FoodIcon과 같은 이유). category가 CATEGORY_PATHS에 없으면(공사/통제·null) 아무것도
// 안 그린다 — 호출하는 쪽에서 있는지 먼저 확인할 것.
export function CategoryIcon({ category, fill = 'currentColor' }) {
  const paths = CATEGORY_PATHS[category]
  if (!paths) return null
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      {paths.fill.map((d, i) => (
        <path key={`f${i}`} d={d} fill={fill} />
      ))}
      {paths.stroke.map((d, i) => (
        <path key={`s${i}`} d={d} fill="none" stroke={fill} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </svg>
  )
}
