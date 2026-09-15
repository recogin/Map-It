// frontend/src/venuePhotos.js
// 카포전(POKA WAR 2026) 장소 사진 — scripts/push_kapo_venues.py 의 building_name과
// 정확히 일치하는 문자열로 매칭한다(장소당 1장 고정, KAPO WAR/ 원본 사진 2026-09-15/16).
const VENUE_PHOTOS = {
  'POSPLEX': '/venues/posplex.jpg',
  'e-Sports COLOSSEUM': '/venues/esports-colosseum.jpg',
  '박태준학술정보관 (T.J. Park Digital Library)': '/venues/library.jpg',
  '대학체육관 (POSTECH Gymnasium)': '/venues/gym.jpg',
  '포항야구장': '/venues/baseball.webp',
  '포항공과대학교 운동장': '/venues/field.jpg',
  '포항공과대학교 대강당': '/venues/auditorium.jpg',
}

// "학생 부스" 마커(building_name은 POSPLEX라 개막식/교류공연/폐막식과 구분이 안 됨)는
// 장소 사진 대신 부스 배치도를 보여준다 — title로 먼저 분기(2026-09-16).
// fit:'contain' 유지(2026-09-16 교체본은 1139x641로 거의 16:9라 cover해도 큰 문제는
// 없지만, cover는 이미지 어느 쪽이 잘릴지 예측이 안 돼서 배치도처럼 가장자리 내용도
// 중요한 이미지엔 안전하게 contain을 그대로 씀).
const BOOTH_LAYOUT = { url: '/venues/booth-layout.png', fit: 'contain' }

export function venuePhoto(event) {
  if (event?.title?.includes('학생 부스')) return BOOTH_LAYOUT
  const url = VENUE_PHOTOS[event?.building_name]
  return url ? { url, fit: 'cover' } : null
}
