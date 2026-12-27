import test from 'node:test'
import assert from 'node:assert/strict'
import { groupTodayEvents, loadGroups } from './mapit-layer.js'

const B = { E3: { name: 'E3', lat: 36.2, lng: 127.2 } }
const now = new Date('2027-01-02T12:00:00')
const ev = (o) => ({
  id: 1,
  date_start: '2027-01-02',
  date_end: null,
  time_start: null,
  time_end: null,
  building_code: null,
  lat: null,
  lng: null,
  zone_id: null,
  ...o,
})

test('같은 건물 행사는 한 그룹, 시작 시각 순, 시각 없음은 뒤', () => {
  const g = groupTodayEvents(
    [
      ev({ id: 1, building_code: 'E3' }),
      ev({ id: 2, building_code: 'E3', time_start: '15:00' }),
      ev({ id: 3, building_code: 'E3', time_start: '10:00' }),
    ],
    B,
    now,
  )
  assert.equal(g.length, 1)
  assert.deepEqual(
    g[0].events.map((e) => e.id),
    [3, 2, 1],
  )
  assert.deepEqual([g[0].lat, g[0].lng], [36.2, 127.2])
})

test('공식 좌표 우선, 없으면 마커 좌표, 둘 다 없으면 제외', () => {
  const g = groupTodayEvents(
    [
      ev({ id: 1, building_code: 'E3', lat: 1, lng: 1 }),
      ev({ id: 2, building_code: 'Z9', lat: 36.5, lng: 127.5 }),
      ev({ id: 3 }),
    ],
    B,
    now,
  )
  assert.deepEqual(
    g.map((x) => [x.key, x.lat]).sort(),
    [
      ['E3', 36.2],
      ['Z9', 36.5],
    ],
  )
})

test('구간형과 어제 끝난 행사는 제외', () => {
  const g = groupTodayEvents(
    [ev({ building_code: 'E3', zone_id: 'z1' }), ev({ building_code: 'E3', date_start: '2027-01-01' })],
    B,
    now,
  )
  assert.deepEqual(g, [])
})

test('API 실패·non-ok·배열 아님이면 빈 배열', async () => {
  assert.deepEqual(await loadGroups('x', B, now, () => Promise.reject(new Error('down'))), [])
  assert.deepEqual(await loadGroups('x', B, now, async () => ({ ok: false, json: async () => [] })), [])
  assert.deepEqual(await loadGroups('x', B, now, async () => ({ ok: true, json: async () => ({}) })), [])
})
