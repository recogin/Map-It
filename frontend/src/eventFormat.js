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

// "지금 진행 중"(LIVE) 판정 — 클라이언트(KST) 시각 기준으로 date_start+time_start ~
// time_end 사이인지 그냥 비교한다. 서버(Worker)에서 계산하면 UTC/KST 변환 버그
// 위험이 또 생겨서(expires_at에서 이미 한 번 겪음) 클라이언트에서 계산하기로 확정
// (2026-09-16, 백엔드 의견). 방문자는 실제로 캠퍼스 현장에 있어 브라우저가 이미
// KST라고 가정해도 안전하다.
export function isLiveNow(event, now = new Date()) {
  if (!event.date_start || !event.time_start || !event.time_end) return false
  const start = new Date(`${event.date_start}T${event.time_start}:00`)
  const endDate = event.is_multiday && event.date_end ? event.date_end : event.date_start
  const end = new Date(`${endDate}T${event.time_end}:00`)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return false
  return now >= start && now <= end
}

// 예정 종료 시각(date_end/time_end)이 지났는지 — 크라우드 제보(ended_reports)와는
// 별개로, 하단 제보 버튼을 숨길지 판단하는 데 쓴다(2026-09-18).
export function hasEnded(event, now = new Date()) {
  if (!event.date_start || !event.time_end) return false
  const endDate = event.is_multiday && event.date_end ? event.date_end : event.date_start
  const end = new Date(`${endDate}T${event.time_end}:00`)
  return !Number.isNaN(end.getTime()) && now > end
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

// 내용 줄의 **글자**를 굵게 — 한 줄 안에서만 짝을 맞추고, 짝이 안 맞는 **는 그대로 둔다.
// 관리자 미리보기(deploy/worker/src/admin.js의 boldHtml)와 같은 규칙이어야 한다.
export function splitBold(line) {
  const parts = []
  const re = /\*\*(.+?)\*\*/g
  let last = 0
  let m
  while ((m = re.exec(line)) !== null) {
    if (m.index > last) parts.push({ text: line.slice(last, m.index), bold: false })
    parts.push({ text: m[1], bold: true })
    last = re.lastIndex
  }
  if (last < line.length) parts.push({ text: line.slice(last), bold: false })
  return parts
}

// ** 표시를 뺀 글자 — 길이 판단("더 보기")에 쓴다.
export function stripBold(text) {
  return text.replace(/\*\*(.+?)\*\*/g, '$1')
}
