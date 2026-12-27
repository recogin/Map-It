// frontend/src/eventFormat.js
// MarkerDetailSheet, SearchPanel 등 여러 화면에서 Event(core/schema.py) 필드를
// 사람이 읽는 문자열로 바꿀 때 공용으로 쓰는 포맷터.

export function formatDateRange(event) {
  if (event.is_multiday && event.date_end && event.date_end !== event.date_start) {
    return `${event.date_start} ~ ${event.date_end}`
  }
  return event.date_start
}

export function formatTimeRange(event) {
  if (!event.time_start) return null
  if (event.time_end && event.time_end !== event.time_start) {
    return `${event.time_start} ~ ${event.time_end}`
  }
  return event.time_start
}

export function formatLocation(event) {
  const parts = [event.building_name, event.room].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : event.location_raw
}

// 구간형 행사(F18, 공사·통제) — category는 유효한 분류지만 구간 식별은 zone_id로 한다.
// zone_id 있는 줄은 핀 대신 선으로 그린다(2026-10-18 B12 배포로 실데이터 생성 가능해짐).
export function isZoneEvent(event) {
  return event.zone_id != null
}

// 끊어진 구간도 하나의 행사로 묶어 세는 집계 키(F23, 2026-10-28) — 백엔드가 아직
// event_group_id를 안 내려줘도(지금 전부 undefined) zone_id로 폴백돼서 지금
// 동작과 같다. 백엔드가 필드를 채우면 코드 변경 없이 바로 하나로 셈.
export function eventGroupKey(event) {
  return event.event_group_id ?? event.zone_id
}

// 분류 칩·필터(F21, 2026-10-25) — 짧은 이름(칩)·긴 이름(딱지·상세) 매핑. 공사/통제는
// 행사가 아니라서 여기 없음(필터 창의 별도 스위치로 따로 다룸, zones 키).
// 물방울 핀 모양 — Figma Marker Pin(12:14) 실제 경로("drop", 48×58.52 캔버스)를
// 폭 28px 기준으로 비례 축소(×0.8485)하고 둘레에 테두리 두께만큼 여백을 둔 값.
// 손으로 다시 그리지 않고 같은 곡선을 썼다. MapView.jsx(핀 렌더링)와
// layer-demo/mapit-layer.js(공식 캠퍼스맵 데모)가 같이 쓴다 — 핀 모양을
// 한 곳에서만 정의해 두 쪽이 어긋나지 않게.
export const PIN_PATH =
  'M15.5 1.5C7.8 1.5 1.5 7.8 1.5 15.5C1.5 25.3 15.5 38 15.5 38C15.5 38 29.5 25.3 29.5 15.5C29.5 7.8 23.2 1.5 15.5 1.5Z'
export const PIN_VIEWBOX = '0 0 31 39.5'

// "기타" 칩은 category가 null인(아직 분류 안 된) 행사를 묶는다.
// 분류 체계 6종으로 재설계(2026-10-25, 백엔드 재배포 version `07253271`, 커밋
// `39a32d2`) — 옛 4종(세미나/강연·행사/공연·동아리 행사·공사/통제)은 Worker가
// 이제 400으로 거부함. 학술/강연 구분은 발표자 신분이 아니라 내용 기준(연구·학술
// 담론=학술, 교육·커리어·대담 등 비학술=강연). 동아리 행사는 "행사"로 흡수.
// 학과 설명회는 11월 전공 배정 시즌 대응 신설.
export const CATEGORY_CHIPS = [
  { key: '학술', short: '학술', long: '학술' },
  { key: '강연', short: '강연', long: '강연' },
  { key: '공연', short: '공연', long: '공연' },
  { key: '행사', short: '행사', long: '행사' },
  { key: '학과 설명회', short: '설명회', long: '학과 설명회' },
  { key: null, short: '기타', long: '기타' },
]

export function categoryLongLabel(category) {
  return CATEGORY_CHIPS.find((c) => c.key === category)?.long ?? null
}

// 분류별 핀 아이콘(F22, 2026-10-28, Figma 408:1526 확정) — 14×14 기준 경로. fill 배열은
// 면(<path fill>), stroke 배열은 선(1.2 두께, 끝·꺾임 둥글게)으로 따로 그린다. 공사/통제·
// null(기타)은 여기 없음 — 기본 흰 점 그대로(핀)거나 "!"(구간)로 별도 처리.
// icons.jsx의 CategoryIcon(React)과 MapView.jsx의 categoryGlyph(SVG 문자열 조립) 둘 다
// 이 데이터 하나를 같이 쓴다.
export const CATEGORY_PATHS = {
  학술: {
    fill: [
      'M1 3.2C3 2.6 5.2 2.8 6.6 4V12.2C5.2 11 3 10.8 1 11.4Z',
      'M13 3.2C11 2.6 8.8 2.8 7.4 4V12.2C8.8 11 11 10.8 13 11.4Z',
    ],
    stroke: [],
  },
  강연: {
    fill: ['M5 3C5 1.9 5.9 1 7 1C8.1 1 9 1.9 9 3V6.5C9 7.6 8.1 8.5 7 8.5C5.9 8.5 5 7.6 5 6.5Z'],
    stroke: ['M3 6.5C3 8.7 4.8 10.5 7 10.5C9.2 10.5 11 8.7 11 6.5', 'M7 10.5V13', 'M4.8 13H9.2'],
  },
  공연: {
    fill: [
      'M5.8 3.2L12.2 1.6V3.6L5.8 5.2Z',
      'M2.2 11.2C2.2 10.2 3.2 9.4 4.2 9.4C5.1 9.4 5.8 10 5.8 10.8C5.8 11.8 4.8 12.6 3.8 12.6C2.9 12.6 2.2 12 2.2 11.2Z',
      'M8.6 9.8C8.6 8.8 9.6 8 10.6 8C11.5 8 12.2 8.6 12.2 9.4C12.2 10.4 11.2 11.2 10.2 11.2C9.3 11.2 8.6 10.6 8.6 9.8Z',
    ],
    stroke: ['M5.8 11V3.4', 'M12.2 9.6V1.8'],
  },
  행사: {
    fill: ['M3.6 1.8H11.8L9.8 4.7L11.8 7.6H3.6Z'],
    stroke: ['M3 1.4V13'],
  },
  '학과 설명회': {
    fill: [
      'M7 1.8L13.5 4.9L7 8L0.5 4.9Z',
      'M3.4 6.7L7 8.4L10.6 6.7V9.6C10.6 10.6 9 11.5 7 11.5C5 11.5 3.4 10.6 3.4 9.6Z',
    ],
    stroke: ['M12.1 5.6V9.6'],
  },
}

// food 칸은 B13 배포 전엔 응답에 아예 없다 — zone_id와 같은 패턴으로 존재 여부만 본다.
export function hasFood(event) {
  return event.food === '식사' || event.food === '간식'
}
export function foodLabel(event) {
  return event.food === '식사' ? '식사 제공' : event.food === '간식' ? '간식 제공' : null
}

// 내용 중 "[신청...](주소)" 모양 링크를 찾아 식사·간식 "제공" 줄 아래에 따로 보여준다
// (F21 spec) — 내용 전체를 다시 파싱하지 않고 라벨에 "신청"이 들어간 링크만 뽑는다.
const SIGNUP_LINK_RE = /\[([^[\]]*신청[^[\]]*)\]\((https?:\/\/[^\s)]+)\)/
export function findSignupLink(summary) {
  if (!summary) return null
  const m = summary.match(SIGNUP_LINK_RE)
  return m ? { label: m[1], url: m[2] } : null
}

// Kakao Map 길찾기 웹 링크 스킴: /link/to/{이름},{위도},{경도}
// (Kakao Maps SDK나 별도 인증 없이 그냥 새 탭으로 열면 됨)
//
// 이름 부분에 제목을 넣었더니, 제목에 "/"가 포함된 경우(예: "Rm. 119, E6-6 /
// Prof. W. Lee") encodeURIComponent가 슬래시를 %2F로 정확히 인코딩해도 Kakao
// 서버가 %2F를 실제 경로 구분자로 취급해서 404가 나는 걸 실측으로 확인함
// (2026-08-20 Day 8 피드백 — 실제 다음 주 행사 3건 중 제목에 "/"가 있던 2건만
// 재현됨, 없던 1건은 정상 동작).
//
// 그래서 이름을 아예 비웠더니(직전 수정) 이번엔 다른 문제가 남 — 이름이
// 없으면 Kakao 서버가 좌표까지 통째로 무시하고 빈 길찾기 화면(target=car,
// 목적지 없음)만 띄워서 "목적지 자동 입력이 안 됨"으로 나타남 (2026-08-22
// Day 9 피드백으로 발견). 이름은 살리고 "/"만 없앴더니, 이번엔 제목에 있던
// "," 때문에 같은 증상(목적지 없이 빈 화면)이 또 재현됨 — Kakao 서버가
// %2C(인코딩된 콤마)도 %2F와 마찬가지로 경로 구분자처럼 취급하는 걸로 보임
// (실측 확인: 이름에 콤마가 있으면 %2C로 정확히 인코딩해도 rt2 파라미터가
// 안 실림). 그래서 "/"와 ","를 둘 다 안전한 문자로 바꿔서 이름은 살리면서
// 두 문제를 모두 피한다.
export function kakaoDirectionsUrl(event) {
  if (event.lat == null || event.lng == null) return null
  const safeName = event.title.replace(/[/,]/g, ' ')
  const name = encodeURIComponent(safeName)
  return `https://map.kakao.com/link/to/${name},${event.lat},${event.lng}`
}

// 구글 캘린더 "추가" 링크(F20, 2026-10-24) — 백엔드 변경 없이 순수 프론트 기능
// (docs/IMPLEMENTATION.md §4-10). action=TEMPLATE으로 열면 로그인한 계정의
// 캘린더에 미리 채운 일정이 뜨고, 사용자가 직접 저장해야 등록됨(API 호출 없음).
// daily_recurring(며칠간 매일 같은 시간대만, 2026-10-14 도입)은 첫날 시간대로
// 일정을 넣고 recur=RRULE:FREQ=DAILY;UNTIL=<끝 날짜>로 매일 반복시킨다(F21,
// 2026-10-25 Cowork 명세 — F20 때는 RRULE 없이 첫날 하루만 넣었었음).
function toCalendarDate(dateStr) {
  return dateStr.replaceAll('-', '')
}
function toCalendarDateTime(dateStr, timeStr) {
  return `${toCalendarDate(dateStr)}T${timeStr.replace(':', '')}00`
}
export function googleCalendarUrl(event) {
  if (!event.date_start) return null
  const endDate = event.is_multiday && event.date_end ? event.date_end : event.date_start
  // daily_recurring은 구글 캘린더 "일정 자체"는 첫날 하루만 — 나머지는 아래 recur가 맡는다.
  const singleDayEnd = event.daily_recurring ? event.date_start : endDate

  let dates
  let ctz = ''
  if (event.time_start && event.time_end) {
    const start = toCalendarDateTime(event.date_start, event.time_start)
    const end = toCalendarDateTime(singleDayEnd, event.time_end)
    dates = `${start}/${end}`
    ctz = '&ctz=Asia%2FSeoul'
  } else {
    // 종일 일정 — 구글 캘린더는 종료일을 "다음 날"로 받는다(배타적 끝).
    const end = new Date(`${endDate}T00:00:00`)
    end.setDate(end.getDate() + 1)
    const pad = (n) => String(n).padStart(2, '0')
    const endStr = `${end.getFullYear()}${pad(end.getMonth() + 1)}${pad(end.getDate())}`
    dates = `${toCalendarDate(event.date_start)}/${endStr}`
  }

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates,
  })
  const location = formatLocation(event)
  if (location) params.set('location', location)
  if (event.summary) params.set('details', plainSummary(event.summary))
  if (event.daily_recurring) params.set('recur', `RRULE:FREQ=DAILY;UNTIL=${toCalendarDate(endDate)}T235959`)

  return `https://calendar.google.com/calendar/render?${params.toString()}${ctz}`
}

// "지금 진행 중"(LIVE) 판정 — 클라이언트(KST) 시각 기준으로 date_start+time_start ~
// time_end 사이인지 그냥 비교한다. 서버(Worker)에서 계산하면 UTC/KST 변환 버그
// 위험이 또 생겨서(expires_at에서 이미 한 번 겪음) 클라이언트에서 계산하기로 확정
// (2026-09-16, 백엔드 의견). 방문자는 실제로 캠퍼스 현장에 있어 브라우저가 이미
// KST라고 가정해도 안전하다.
export function isLiveNow(event, now = new Date()) {
  if (!event.date_start || !event.time_start || !event.time_end) return false
  // "매일 반복"(daily_recurring, 2026-10-14) — "[KAI-X Chemistry]"처럼 여러 날에 걸쳐
  // 매일 같은 시간대만 하는 행사. 아래 일반 규칙대로라면 date_start~date_end 전체를
  // 하나의 연속 구간으로 봐서 밤에도 LIVE로 떴다(실사용 버그 발견). 관리자가 켠
  // 행사만 "오늘 날짜가 기간 안이고, 지금 시각이 매일의 time_start~time_end 안"으로
  // 따로 본다. time_end가 time_start보다 이른(자정 넘어가는) 경우는 없다고 가정.
  if (event.daily_recurring) {
    const today = toISODate(now)
    const endDate = event.date_end || event.date_start
    if (today < event.date_start || today > endDate) return false
    const [sh, sm] = event.time_start.split(':').map(Number)
    const [eh, em] = event.time_end.split(':').map(Number)
    const nowMinutes = now.getHours() * 60 + now.getMinutes()
    return nowMinutes >= sh * 60 + sm && nowMinutes <= eh * 60 + em
  }
  const start = new Date(`${event.date_start}T${event.time_start}:00`)
  const endDate = event.is_multiday && event.date_end ? event.date_end : event.date_start
  const end = new Date(`${endDate}T${event.time_end}:00`)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return false
  return now >= start && now <= end
}

// 예정 종료 시각(date_end/time_end)이 지났는지 — 크라우드 제보(ended_reports)와는
// 별개로, 하단 제보 버튼을 숨길지 판단하는 데 쓴다(2026-09-18).
// daily_recurring이어도 이 기준(마지막 날 time_end)은 그대로 맞다 — "완전히
// 끝났다"는 뜻이지 "지금 이 순간이 아니다"는 뜻이 아니라서, isLiveNow와 달리
// 손댈 필요가 없다(2026-10-14 확인).
export function hasEnded(event, now = new Date()) {
  if (!event.date_start || !event.time_end) return false
  const endDate = event.is_multiday && event.date_end ? event.date_end : event.date_start
  const end = new Date(`${endDate}T${event.time_end}:00`)
  return !Number.isNaN(end.getTime()) && now > end
}

// "끝남" 단일 정의 — 서버가 조기 종료로 표시했거나(event.ended, B8), 예정 종료 시각이
// 지났을 때(hasEnded)만. 종료 제보 건수(ended_reports)는 더 이상 끝남 판정에 안 쓴다
// — 쌓여도 자동으로 끝난 걸로 바뀌지 않고, 관리자가 직접 판단한다(F7, 2026-10-07).
// B8 전에는 event.ended가 없으니 undefined는 false로 본다.
export function isEventEnded(event, now = new Date()) {
  return event.ended === true || hasEnded(event, now)
}

// "오늘"(기기 날짜, KST 가정)인지 — 지도 핀 상태(오늘 초록 / 내일 이후 날짜 꼬리표)
// 판단에 쓴다. 날짜 문자열(YYYY-MM-DD)은 그대로 비교해도 시간순과 같다.
export function isEventToday(event, now = new Date()) {
  const today = toISODate(now)
  const end = event.date_end || event.date_start
  return event.date_start <= today && today <= end
}

function toISODate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// 지도는 "오늘" 행사만(F26, 2026-11-09 확정) — 안 끝난 행사는 오늘(지금 진행 중
// 포함)이어야 하고, 끝난 행사는 "오늘 끝났어야" 지도에 남는다(F7의 3일 유지는
// 일정 탭 "지난 행사"로만 옮기고 지도에서는 뺌). 구간형 행사(zone)는 이 함수
// 대상이 아니다 — 호출하는 쪽에서 미리 걸러진 점 마커만 넘길 것.
export function isTodayMapEvent(event, now = new Date()) {
  if (isEventEnded(event, now)) {
    const end = event.date_end || event.date_start
    return end === toISODate(now)
  }
  return isEventToday(event, now)
}

// "이번 주"(오늘부터 6일 뒤까지, 요일 경계 없이 굴러가는 7일 창)에 걸치는지 — 일정
// 탭 "이번 주" 범위 필터(F8, 2026-10-10)에 쓴다. 여러 날짜 행사는 기간이 창과
// 겹치기만 해도 포함(이미 시작해서 이번 주까지 이어지는 행사도 보여야 하므로).
export function isEventThisWeek(event, now = new Date()) {
  const today = toISODate(now)
  const weekEndDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 6)
  const weekEnd = toISODate(weekEndDate)
  const end = event.date_end || event.date_start
  return event.date_start <= weekEnd && end >= today
}

// 핀 꼬리표 날짜("10.8") — date_start의 월/일, 앞자리 0 없음.
export function formatPinTag(event) {
  const d = new Date(`${event.date_start}T00:00:00`)
  if (Number.isNaN(d.getTime())) return event.date_start
  // "10/23"는 분수로 헷갈린다는 2026-10-18 동기 피드백(2026-10-27 반영) — 점으로.
  return `${d.getMonth() + 1}.${d.getDate()}`
}

// source_url 라벨 — 원문 URL을 그대로 노출하지 말고 "{제목} 소개 보기"로 표시해달라는
// 요청(2026-09-16). title의 "[카포전] " 같은 대괄호 접두사는 라벨에서 떼어낸다.
export function sourceLinkLabel(event) {
  const title = (event.title || '').replace(/^\[.*?\]\s*/, '')
  return `${title} 소개 보기`
}

// ---- 화면 표기(Figma Screens 기준, 2026-10-02) ----
// 상세 시트·겹침 목록은 "9월 18일 (금) · 16:30–21:30" 형태로 쓴다.
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

export function formatKoreanDate(dateStr) {
  if (!dateStr) return ''
  const d = new Date(`${dateStr}T00:00:00`)
  if (Number.isNaN(d.getTime())) return dateStr
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`
}

// 날짜(여러 날이면 범위) + 시간을 한 줄로.
export function formatWhen(event) {
  let date = formatKoreanDate(event.date_start)
  if (event.is_multiday && event.date_end && event.date_end !== event.date_start) {
    date = `${date} ~ ${formatKoreanDate(event.date_end)}`
  }
  let time = ''
  if (event.time_start) {
    time = event.time_end && event.time_end !== event.time_start ? `${event.time_start}–${event.time_end}` : event.time_start
  }
  return [date, time].filter(Boolean).join(' · ')
}

// 받침 유무에 따라 조사를 고른다 — josa('광장', '으로', '로') → '광장으로'.
// 한글로 끝나지 않으면(숫자·영문) 판단할 수 없어 '(으)로'처럼 둘 다 적는다.
export function josa(word, withBatchim, withoutBatchim) {
  const last = (word || '').trim().slice(-1)
  const code = last.charCodeAt(0)
  if (!last || code < 0xac00 || code > 0xd7a3) {
    const extra = withBatchim.slice(0, withBatchim.length - withoutBatchim.length)
    return `${word}(${extra})${withoutBatchim}`
  }
  const jong = (code - 0xac00) % 28
  // '으로/로'만 예외: ㄹ 받침은 받침 없는 쪽을 따른다(서울로).
  const useWith = jong !== 0 && !(withoutBatchim === '로' && jong === 8)
  return `${word}${useWith ? withBatchim : withoutBatchim}`
}

// 내용 줄의 표기 — 공지 원문과 관리자 미리보기(deploy/worker/src/admin.js의 inlineHtml·
// summaryPreviewHtml)가 같은 규칙을 쓴다. 바꾸면 두 곳을 같이 고칠 것.
const INLINE_RE = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|\*\*(.+?)\*\*|==([^=\s](?:[^=]*[^=\s])?)==/g
const LINK_HEAD_RE = /^\[[^\]\n]+\]\(https?:\/\//

// 한 줄을 조각으로 나눈다. 굵게·초록·링크의 안쪽은 같은 규칙으로 다시 나눈다.
export function splitInline(text) {
  const parts = []
  const re = new RegExp(INLINE_RE.source, 'g')
  let last = 0
  let m
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push({ kind: 'text', text: text.slice(last, m.index) })
    if (m[3] != null) parts.push({ kind: 'bold', children: splitInline(m[3]) })
    else if (m[1] != null) parts.push({ kind: 'link', href: m[2], children: splitInline(m[1]) })
    else parts.push({ kind: 'green', children: splitInline(m[4]) })
    last = re.lastIndex
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) })
  return parts
}

// 줄 머리로 종류를 정한다: 빈 줄 → 간격, "## " 작은 제목, "- " 목록, 시간 줄, "[" 들여쓴 줄, 보통 줄.
// "## "·"- "는 뒤에 글자가 있을 때만 머리로 본다. 시간·들여쓴 줄은 여러 줄 내용에서만.
export function parseSummaryLine(line, structured) {
  if (line === '') return { kind: 'gap' }
  if (line.startsWith('## ') && line.slice(3).trim()) return { kind: 'h', body: line.slice(3).trim() }
  if (line.startsWith('- ') && line.slice(2).trim()) return { kind: 'li', body: line.slice(2).trim() }
  const t = structured && line.match(/^(\d{2}:\d{2})\s(.+)$/)
  if (t) return { kind: 'time', time: t[1], body: t[2] }
  if (structured && line.charAt(0) === '[' && !LINK_HEAD_RE.test(line)) return { kind: 'item', body: line }
  return { kind: 'line', body: line }
}

function plainText(parts) {
  return parts.map((p) => (p.kind === 'text' ? p.text : plainText(p.children))).join('')
}

// 일정 탭 카드의 부제(F9, EVENT_CONTENT_STYLE.md §0-1) — summary 첫 줄만 뽑아 표기를
// 뺀 글자로. structured=true로 강제해 parseSummaryLine의 머리 규칙(##·-·HH:MM은
// 떼고, "[" 줄은 그대로)을 한 줄에도 그대로 적용한다 — item 종류는 body가 원래 줄
// 그대로라 "[1] 부스"도 안 잘리고 나온다.
export function summarySubtitle(summary) {
  const line = (summary || '').split('\n')[0] || ''
  if (!line) return ''
  const { body } = parseSummaryLine(line, true)
  return body == null ? '' : plainText(splitInline(body))
}

// 표기를 뺀 글자 — "더 보기" 길이 판단에 쓴다.
export function plainSummary(summary) {
  const lines = summary.split('\n')
  const structured = lines.length > 1
  return lines
    .map((line) => {
      const p = parseSummaryLine(line, structured)
      return p.body == null ? '' : plainText(splitInline(p.body))
    })
    .join('\n')
}
