// De landingsplek van de bezoeker. Voorlopig in localStorage; later komt hier de backend.

const KEY = 'flight305.landing'
let memory = null // als localStorage geblokkeerd is, onthouden we de plek tot het herladen

/** Het gebied dat op de kaart staat. */
export const MAP_BOUNDS = { latMin: 45.55, latMax: 46.1, lngMin: -122.95, lngMax: -122.25 }

/** Kaartpositie → lat/lng. u: 0 = west, 1 = oost. v: 0 = zuid, 1 = noord. */
export function mapToLatLng(u, v) {
  const b = MAP_BOUNDS
  return { lat: b.latMin + v * (b.latMax - b.latMin), lng: b.lngMin + u * (b.lngMax - b.lngMin) }
}

/** Het omgekeerde: lat/lng → kaartpositie (u, v). */
export function latLngToMap(lat, lng) {
  const b = MAP_BOUNDS
  return { u: (lng - b.lngMin) / (b.lngMax - b.lngMin), v: (lat - b.latMin) / (b.latMax - b.latMin) }
}

export function saveLanding({ lat, lng }) {
  memory = { lat, lng }
  try {
    localStorage.setItem(KEY, JSON.stringify(memory))
  } catch {
    // privémodus: enkel in het geheugen
  }
}

/** De bewaarde plek { lat, lng }, of null als er nog geen (geldige) is. */
export function getLanding() {
  try {
    const { lat, lng } = JSON.parse(localStorage.getItem(KEY)) ?? {}
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng }
  } catch {
    // onleesbaar: val terug op het geheugen
  }
  return memory
}
