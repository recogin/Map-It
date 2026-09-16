// frontend/src/categories.js
// 종목별 필터 + 핀 아이콘화 (docs/KAPOWAR_PLAN.md "바로 반영") — title 키워드로 카테고리를
// 유추한다. 백엔드/DB 변경 없음, 프론트 전용. 세션 내에서만 기억(#11 개인화와는 별개).
//
// 2026-09-14 확정(4분류): IT 종목(컴퓨터로 하는 종목) / 퀴즈 / 구기 종목 / 부스·공연.
// 아이콘은 Noto Emoji(흑백 벡터 이모지 폰트, index.html에서 Google Fonts로 로드) —
// 일반 컬러 이모지 폰트와 달리 진짜 폰트라 color로 흰색/원하는 색을 칠할 수 있다.

export const CATEGORIES = [
  { key: 'computer', label: 'IT 종목', emoji: '🎮', keywords: ['e-sports', 'e스포츠', 'ai', '해킹'] },
  { key: 'quiz', label: '퀴즈', emoji: '❓', keywords: ['퀴즈'] },
  { key: 'ball', label: '구기 종목', emoji: '⚽', keywords: ['축구', '야구', '농구'] },
  { key: 'booth', label: '부스·공연', emoji: '🎉', keywords: ['부스', '공연', '영상제', '개막식', '폐막식', '전야제', '푸드트럭'] },
]

export function categorize(title) {
  const t = (title || '').toLowerCase()
  for (const cat of CATEGORIES) {
    if (cat.keywords.some((k) => t.includes(k.toLowerCase()))) return cat.key
  }
  return null
}

export function categoryMeta(key) {
  return CATEGORIES.find((c) => c.key === key) || null
}
