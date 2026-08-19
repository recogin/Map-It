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
export function kakaoDirectionsUrl(event) {
  if (event.lat == null || event.lng == null) return null
  const name = encodeURIComponent(event.title)
  return `https://map.kakao.com/link/to/${name},${event.lat},${event.lng}`
}
