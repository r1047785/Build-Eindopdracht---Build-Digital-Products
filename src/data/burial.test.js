// Uitvoeren met: node --test
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getBurial, latLngToMeters, metersToLatLng } from './burial.js'

const landing = { lat: 45.86, lng: -122.55 }

test('meters worden lat/lng en weer terug', () => {
  const p = metersToLatLng(landing, 42, -17)
  assert.ok(p.lat < landing.lat && p.lng > landing.lng) // zuid en oost
  const { east, north } = latLngToMeters(landing, p)
  assert.ok(Math.abs(east - 42) < 1e-6 && Math.abs(north + 17) < 1e-6)
})

test('één graad breedte is ongeveer 111 km, lengte korter op deze breedte', () => {
  assert.ok(Math.abs(metersToLatLng(landing, 0, 111195).lat - landing.lat - 1) < 1e-3)
  const lng = metersToLatLng(landing, 1000, 0).lng - landing.lng
  assert.ok(Math.abs(lng - 1000 / (111195 * Math.cos((45.86 * Math.PI) / 180))) < 1e-6)
})

test('zonder opslag is er geen begraafplek', () => {
  assert.equal(getBurial(), null) // in node bestaat localStorage niet: geen fout, gewoon null
})
