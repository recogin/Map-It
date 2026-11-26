// 행사 제보 — 붙여넣은 공지 원문에 날짜·장소·시간이 들어 있는지 보내기 전에 확인한다.
//
// 제출된 글은 서버에서 바로 처리되지 않고 매시 도는 scripts/process_submissions.py가
// core/extractor_regex.py로 읽는다(docs/IMPLEMENTATION.md §4-10). 거기서 날짜나 장소를
// 못 찾으면 지도에 올라가지 않고 조용히 실패하므로, 같은 기준을 여기서 미리 적용해
// 빠진 항목만 제보자에게 물어본다. 아래 정규식은 core/regex_utils.py의 것을 옮긴
// 것이라, 그쪽 규칙이 바뀌면 여기도 맞춰야 한다(대조 방법: frontend/CLAUDE.md "행사 제보").
//
// 판단이 서버와 어긋날 때를 대비해 "모르면 물어본다" 쪽으로 기운다 — 있는데 한 번 더
// 묻는 건 불편에 그치지만, 없는데 안 묻고 보내면 제보가 버려진다.

// maps/kaist/buildings.json의 건물 이름·별칭(2026-10-02 기준). 건물이 추가되면 갱신.
const BUILDING_NAMES = [
  '기초과학연구원 KAIST 캠퍼스', '김병호·김삼열 IT융합 빌딩', '롯데-카이스트 R&D 센터', '캘리포니아 베이커리&카페', 'KAIST 정문 경비실',
  '고성능집적시스템연구센터', '류근철 스포츠 컴플렉스', '자동차기술대학원 실험동', 'KI Building', '원자력 및 양자공학과', '지오센트리퓨지 실험동',
  '건설 및 환경공학과', '대전질환모델동물센터', '인터내셔널빌리지 A', '인터내셔널빌리지 B', '인터내셔널빌리지 C', 'KAIST 미술관',
  'KAIST 클리닉', '서측 생활관지원실', '에너지환경연구센터', '크래프톤SoC빌딩', '산업디자인학과동', '생활지원관 북축', '슈퍼컴퓨팅지원동',
  '외국인교수아파트', '인공위성연구센터', '인문사회과학부동', '장영신 학생회관', '지식서비스공학과', '홍&박 KI빌딩', 'KAIMARU', 'KI Bldg',
  'fMRI 센터', '기초실험연구동', '기혼자 기숙사', '나노종합기술원', '미래융합소자동', '생명화학공학과', '스포츠컴플렉스', '의과학연구센터',
  '인문사회과학동', '인터내셔널센터', '정보전자공학동', '파팔라도 센터', '학생회관 #1', '학생회관 #2', '항공우주공학과', 'LG세미콘홀',
  'R&D 센터', '교직원 숙소', '동문 경비실', '롯데카이스트', '산업경영학동', '생활관지원실', '신소재공학과', '융합콘텐츠동', '중앙분석센터',
  '카이스트약국', 'KI 빌딩', '갈릴레이관', '교육지원동', '교직원회관', '궁리실험관', '기계공학과', '기계공학동', '기초과학동', '동문창업관',
  '생명과학과', '서측기계실', '수리과학과', '양분순빌딩', '응용공학동', '자연과학동', '정문술빌딩', '중앙기계실', '창의학습관', '카이라운지',
  '카이스트홀', '풍동실험실', '학술문화관', '교수회관', '교양분관', '노천극장', '동측식당', '물리학과', '서브웨이', '서측식당', '유레카관',
  '중앙창고', '카이마루', '파팔라도', '학생식당', '학생회관', '항공우주', '행정분관', 'W11', '계룡관', '교육관', '기계과', '기계동',
  '나눔관', '나들관', '나래관', '다솜관', '대강당', '문화관', '미르관', '미술관', '벤처동', '사랑관', '산경동', '산디동', '새늘동',
  '생화공', '성실관', '세종관', '소망관', '신뢰관', '신소재', '신학관', '실습동', '양분순', '여울관', '응공동', '인사동', '자과동',
  '지혜관', '진리관', '창의관', '키움관', '태울관', '화학과', '희망관',
]

// 두 글자 이하 별칭 — 다른 낱말 속에 섞여 나오므로("전자금융") 앞뒤가 비었을 때만 인정.
const BUILDING_SHORT_NAMES = [
  'KI', 'N1', '가동', '건환', '교분', '궁리', '궁실', '기공', '나동', '다동', '동측', '라동', '마동', '물리', '바뇌',
  '바동', '본관', '산디', '생명', '스컴', '신학', '약국', '원양', '전산', '전자', '창학', '카마', '캘포', '파팔', '항공',
  '화학',
]

const WORD = '가-힣A-Za-z0-9'
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const BUILDING_CODE_RE = new RegExp(`(^|[^A-Za-z0-9])[ENSW]\\d{1,2}(?:-\\d+)?(?![A-Za-z0-9])`, 'i')
const BUILDING_NAME_RE = new RegExp(
  `KI\\s*(?:빌딩|Building|Bldg\\.?)|${BUILDING_NAMES.map(escapeRe).join('|')}`,
  'i'
)
const BUILDING_SHORT_RE = new RegExp(
  `(^|[^${WORD}])(?:${BUILDING_SHORT_NAMES.map(escapeRe).join('|')})(?![${WORD}])`,
  'i'
)

const ROOM_SUFFIX = '(?:연구실|세미나실|강의실|회의실|사무실|실습실|전산실|센터)'
const ROOM_TRAILING = `(?:\\s+[가-힣][가-힣\\s]{0,14}${ROOM_SUFFIX})?`
const ROOM_RE = new RegExp(
  [
    '#\\d+(?:\\s*,\\s*#\\d+)*(?:\\s*/\\s*[^,\\n]{1,30})?',
    `\\d+층\\s*\\d+호${ROOM_TRAILING}`,
    `\\d+호(?:\\s*\\([^)]{1,30}\\))?${ROOM_TRAILING}`,
    'Room\\s*#?\\d+',
    '\\d+층\\s*[가-힣][가-힣\\s]{0,18}(?:공간|복도|홀|실)',
    '대세미나실|소세미나실|중세미나실|대강당|소강당|세미나실|회의실|로비',
    'Matrix\\s*Hall',
  ].join('|'),
  'i'
)

const LOCATION_FIELD_RE = /[□\s]*장소\*{0,2}\s*[:：][ \t]*([^\n□]+)/
const PERIOD_FIELD_RE = /[□\s]*기간\*{0,2}\s*[:：][ \t]*([^\n□]+)/
const CONTACT_FIELD_RE =
  /(?:문의\s*처?|연락\s*처|담당\s*(?:자|부서)?|Contacts?|Inquir(?:y|ies))\s*[:：][^\n□■◎※▶]*/gi
const POSTED_DATE_RE =
  /(?:작성일|등록일|게시일)\*{0,2}\s*[:：]?\s*\d{4}\s*[년.\-/]\s*\d{1,2}\s*[월.\-/]\s*\d{1,2}\s*일?(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?/g

const EN_MONTH =
  '(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)'

function isRealDate(month, day, year = new Date().getFullYear()) {
  const m = Number(month)
  const d = Number(day)
  if (!(m >= 1 && m <= 12 && d >= 1)) return false
  return d <= new Date(Number(year), m, 0).getDate()
}

function hasDate(source) {
  const text = source.replace(POSTED_DATE_RE, '')
  const full = /(\d{4})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})/g
  for (const m of text.matchAll(full)) {
    if (isRealDate(m[2], m[3], m[1])) return true
  }
  const en = new RegExp(`(?:^|[^A-Za-z])${EN_MONTH}\\.?\\s+\\d{1,2}(?:\\s*[~\\-–]\\s*\\d{1,2})?,?\\s+\\d{4}(?!\\d)`, 'i')
  if (en.test(text)) return true

  // 여기부터는 연도 없는 표기. 파이썬 \b는 한글도 낱말 글자로 봐서 "10/8에"처럼 조사가
  // 바로 붙으면 서버가 날짜로 인정하지 않는다 — 같은 조건으로 맞춘다.
  const rest = text.replace(full, ' ')
  for (const m of rest.matchAll(/(^|[^\d])(\d{1,2})\s*[./]\s*(\d{1,2})\s*[~-]\s*(\d{1,2})(?!\s*[.:/\d])/g)) {
    if (isRealDate(m[2], m[3]) || isRealDate(m[2], m[4])) return true
  }
  for (const m of rest.matchAll(/(\d{1,2})\s*월\s*(\d{1,2})일/g)) {
    if (isRealDate(m[1], m[2])) return true
  }
  const bare = new RegExp(`(^|[^${WORD}_])(\\d{1,2})[/.](\\d{1,2})(?![${WORD}_])`, 'g')
  for (const m of rest.matchAll(bare)) {
    if (isRealDate(m[2], m[3])) return true
  }
  return false
}

function hasBuilding(text) {
  return BUILDING_CODE_RE.test(text) || BUILDING_NAME_RE.test(text) || BUILDING_SHORT_RE.test(text)
}

function hasTime(text) {
  return (
    // 기간: 2026.08.11 10:00:00 ~ 2026.08.11 12:00:00
    /기간\*{0,2}\s*[:：]\s*\d{4}\s*[.\-/]\s*\d{1,2}\s*[.\-/]\s*\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?\s*[~-]\s*(?:\d{4}\s*[.\-/]\s*\d{1,2}\s*[.\-/]\s*\d{1,2}\s+)?\d{1,2}:\d{2}/.test(text) ||
    /\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?\s*[~-]\s*\d{1,2}:\d{2}/i.test(text) || // 16:00~18:00
    /(?:오전|오후)\s*\d{1,2}\s*시/.test(text) || // 오후 2시
    /[□\s]*시간\*{0,2}\s*[:：]\s*\d{1,2}:\d{2}/.test(text) || // 시간: 10:00
    /\d{1,2}:\d{2}\s*(?:am|pm)/i.test(text) // 4:00 PM
  )
}

// 공지 원문에서 무엇을 찾았는지 — { date, place, time } (true = 찾음).
export function checkNotice(text) {
  const period = text.match(PERIOD_FIELD_RE)?.[1]?.trim()
  const location = text.match(LOCATION_FIELD_RE)?.[1]?.trim()
  return {
    date: hasDate(period || text),
    place: Boolean(location) || hasBuilding(text.replace(CONTACT_FIELD_RE, ' ')) || ROOM_RE.test(text),
    time: hasTime(text),
  }
}

// 제보자가 추가로 적어 준 값을 서버 추출기가 읽는 라벨("기간:"·"시간:"·"장소:") 줄로
// 원문 뒤에 붙인다. 앞이 아니라 뒤인 이유: 추출기가 첫 줄을 제목으로 쓴다.
// 원문 없이(F29, 링크만 보낼 때) 추가 값만 있으면 라벨 블록만 돌려준다.
export function composeSubmission(text, { date, time, place } = {}) {
  const lines = []
  if (date) lines.push(`기간: ${date}`)
  if (time) lines.push(`시간: ${time}`)
  if (place?.trim()) lines.push(`장소: ${place.trim()}`)
  const body = text.trim()
  if (!lines.length) return body
  return body ? `${body}\n\n[제보자 보완 정보]\n${lines.join('\n')}` : `[제보자 보완 정보]\n${lines.join('\n')}`
}

export const NOTICE_MAX_LENGTH = 5000 // Worker postSubmission이 5000자에서 자른다
