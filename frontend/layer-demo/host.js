// 공식 캠퍼스맵 데모 호스트 — 공식 지도를 흉내 내는 최소 페이지. 건물 마커를 먼저
// 찍고(Map-It API가 죽어도 이 지도는 남아야 함) 그다음 mountMapitLayer를 건다.
import { mountMapitLayer } from './mapit-layer.js'

const API_BASE = 'https://mapit-api.recogin.workers.dev'

function getDemoNow() {
  const date = new URLSearchParams(window.location.search).get('date')
  if (!date) return new Date()
  const d = new Date(`${date}T12:00:00`)
  return Number.isNaN(d.getTime()) ? new Date() : d
}

async function main() {
  const buildings = await fetch('./layer-demo/official_buildings.json').then((r) => r.json())

  const kakao = window.kakao
  const container = document.getElementById('map')
  const map = new kakao.maps.Map(container, {
    center: new kakao.maps.LatLng(36.3721, 127.3604),
    level: 4,
  })

  // 공식 지도 흉내 — 건물 코드마다 기본 마커. Map-It 레이어가 실패해도 이건 남는다.
  for (const info of Object.values(buildings)) {
    new kakao.maps.Marker({ position: new kakao.maps.LatLng(info.lat, info.lng), map, title: info.name })
  }

  const toggleBtn = document.getElementById('toggle-btn')
  const { setVisible, count } = await mountMapitLayer(map, { apiBase: API_BASE, buildings, now: getDemoNow() })

  let visible = true
  toggleBtn.textContent = `오늘 행사 ${count}`
  toggleBtn.addEventListener('click', () => {
    visible = !visible
    setVisible(visible)
    toggleBtn.classList.toggle('mapit-layer-toggle--off', !visible)
  })
}

kakao.maps.load(main)
