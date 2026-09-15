// frontend/src/venuePhotos.js
// 카포전(POKA WAR 2026) 장소 사진 — scripts/push_kapo_venues.py 의 building_name과
// 정확히 일치하는 문자열로 매칭한다(장소당 1장 고정, KAPO WAR/ 원본 사진 2026-09-15).
// 대강당(전야제 장소)은 사진이 없어 매핑에서 빠져 있음 — 해당 카드는 사진 없이 렌더.
const VENUE_PHOTOS = {
  'POSPLEX': '/venues/posplex.jpg',
  'e-Sports COLOSSEUM': '/venues/esports-colosseum.jpg',
  '박태준학술정보관 (T.J. Park Digital Library)': '/venues/library.jpg',
  '대학체육관 (POSTECH Gymnasium)': '/venues/gym.jpg',
  '포항야구장': '/venues/baseball.webp',
  '포항공과대학교 운동장': '/venues/field.jpg',
}

export function venuePhotoUrl(event) {
  return VENUE_PHOTOS[event?.building_name] || null
}
