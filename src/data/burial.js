// De begraafplek van de bezoeker. Voorlopig in localStorage; later komt hier de backend (PATCH /cases/:id).

const KEY = 'flight305.burial'
const EARTH_RADIUS = 6371008.8 // gemiddelde straal in meter
const RAD = Math.PI / 180
let memory = null // als localStorage geblokkeerd is, onthouden we de plek tot het herladen

/** Meters rond een vertrekpunt → lat/lng. east en north in meter; over een paar honderd meter is de aarde plat genoeg. */
export function metersToLatLng(origin, east, north) {
  const perLat = EARTH_RADIUS * RAD // meter per graad breedte
  const perLng = perLat * Math.cos(origin.lat * RAD) // en per graad lengte, op deze breedte
  return { lat: origin.lat + north / perLat, lng: origin.lng + east / perLng }
}

/** Het omgekeerde van metersToLatLng: lat/lng → { east, north } in meter vanaf origin. */
export function latLngToMeters(origin, { lat, lng }) {
  const perLat = EARTH_RADIUS * RAD
  const perLng = perLat * Math.cos(origin.lat * RAD)
  return { east: (lng - origin.lng) * perLng, north: (lat - origin.lat) * perLat }
}

export function saveBurial({ lat, lng }) {
  memory = { lat, lng }
  try {
    localStorage.setItem(KEY, JSON.stringify(memory))
  } catch {
    // privémodus: enkel in het geheugen
  }
}

/** De bewaarde begraafplek { lat, lng }, of null als er nog geen (geldige) is. */
export function getBurial() {
  try {
    const { lat, lng } = JSON.parse(localStorage.getItem(KEY)) ?? {}
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng }
  } catch {
    // onleesbaar: val terug op het geheugen
  }
  return memory
}
