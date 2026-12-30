// Uitvoeren met: node --test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { metersToLatLng } from './burial.js'
import { validateCase } from './case.js'
import { MAP_BOUNDS } from './landing.js'
import { PLACES } from './places.js'
import { DIG_METERS, dig, getHints, makeHints, metersBetween } from './secrets.js'

const tena = PLACES.find((p) => p.name === 'Tena Bar')
const near = (east, north) => ({ ...metersToLatLng(tena, east, north), name: 'De Schim', age: 23 })

test('hints: windstreek, eigenaar en afstanden', () => {
  const hints = makeHints(near(6000, 6000))
  assert.equal(hints[0], 'Ongeveer 10 km ten noordoosten van Tena Bar.')
  assert.equal(hints[1], 'Begraven door iemand van 23 jaar. De naam begint met een D.')
  assert.match(hints[2], /^8 km van Tena Bar en \d+ km van Battle Ground\.$/)
  assert.match(makeHints(near(0, -9000))[0], /ten zuiden van/)
  assert.match(makeHints(near(-9000, 0))[0], /ten westen van/)
  assert.match(makeHints(near(-6000, 6200))[0], /ten noordwesten van/)
  assert.match(makeHints(near(0, 500))[0], /^Vlak bij Tena Bar, aan de kant van het noorden\.$/)
})

test('graven lukt net binnen de straal en niet net erbuiten', async () => {
  const [first] = await getHints()
  assert.equal(await dig(first.id, metersToLatLng(first, DIG_METERS + 5, 0)), null)
  assert.equal(await dig('bestaat-niet', first), null)
  const dossier = await dig(first.id, metersToLatLng(first, DIG_METERS - 5, 0))
  assert.deepEqual(validateCase(dossier), {})
})

test('de voorbeelden liggen op de kaart en ver genoeg uit elkaar, en de hints verklappen niets', async () => {
  const cases = await getHints()
  assert.equal(cases.length, 6)
  const b = MAP_BOUNDS
  for (const c of cases) {
    assert.deepEqual(Object.keys(c), ['id', 'lat', 'lng', 'hints'])
    assert.ok(c.lat > b.latMin + 0.02 && c.lat < b.latMax - 0.02 && c.lng > b.lngMin + 0.03 && c.lng < b.lngMax - 0.03)
    for (const d of cases) assert.ok(c === d || metersBetween(c, d) > 6000)
  }
})
