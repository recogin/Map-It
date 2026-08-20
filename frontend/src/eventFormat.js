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
// 재현됨, 없던 1건은 정상 동작). 이름은 지도 위 라벨용일 뿐 목적지 좌표엔
// 영향이 없어서, 제목이 뭐든 안전하도록 아예 비워서 이 문제를 원천 차단한다.
export function kakaoDirectionsUrl(event) {
  if (event.lat == null || event.lng == null) return null
  return `https://map.kakao.com/link/to/,${event.lat},${event.lng}`
}
