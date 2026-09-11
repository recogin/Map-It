// frontend/src/geo.js
// 내 위치 + 거리 표시(이슈 #20)에 쓰는 순수 유틸. docs/FRONTEND_POKA.md §2-1.

export function haversine(a, b) {
  const R = 6371000 // meters
  const toRad = (d) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}

export function formatDistance(m) {
  if (m == null) return null
  if (m < 1000) return `${Math.round(m / 10) * 10}m`
  return `${(m / 1000).toFixed(1)}km`
}

// event(lat/lng 있을 때만)와 내 위치 사이 거리(m). 좌표 없으면 null.
export function distanceTo(me, event) {
  if (!me || event.lat == null || event.lng == null) return null
  return haversine(me, { lat: event.lat, lng: event.lng })
}
