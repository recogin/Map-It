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
// 배치도는 세로로 긴 이미지(844x1024)라 다른 사진들처럼 16:9로 cover하면 대부분
// 잘려나가서, fit:'contain'으로 표시해 전체 내용이 보이게 한다.
const BOOTH_LAYOUT = { url: '/venues/booth-layout.png', fit: 'contain' }

export function venuePhoto(event) {
  if (event?.title?.includes('학생 부스')) return BOOTH_LAYOUT
  const url = VENUE_PHOTOS[event?.building_name]
  return url ? { url, fit: 'cover' } : null
}
