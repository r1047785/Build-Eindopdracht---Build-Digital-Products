// De begraven geheimen van anderen. Voorlopig verzonnen voorbeelden; later komt hier de backend.
// getHints() en dig() hebben al de vorm van GET /cases/hints en POST /cases/:id/dig: enkel dit bestand moet dan veranderen.
import { latLngToMeters } from './burial.js'
import { PLACES } from './places.js'

export const DIG_METERS = 1000 // zo dicht moet je zitten om iets te vinden
const KEY = 'flight305.finds'
let memory = [] // als localStorage geblokkeerd is, onthouden we de vondsten tot het herladen

// VOORBEELDEN: geen echte bezoekers, geen echte geheimen
const CASES = [
  { id: 'vb-1', name: 'Mira', age: 27, photo: null, avatar: 1, lat: 45.71, lng: -122.64, secret: 'Ik heb op het werk maandenlang iemand met de verkeerde naam aangesproken. Nu is het te laat om het nog recht te zetten.' },
  { id: 'vb-2', name: 'Oscar', age: 41, photo: null, avatar: 0, lat: 45.875, lng: -122.42, secret: 'De beroemde taart van mijn grootmoeder, die iedereen elk jaar vraagt, komt al tien jaar uit de supermarkt.' },
  { id: 'vb-3', name: 'Juno', age: 19, photo: null, avatar: 5, lat: 45.96, lng: -122.72, secret: 'Ik heb de plant van mijn buurvrouw laten sterven en een nieuwe gekocht. Ze zegt dat hij nooit mooier was.' },
  { id: 'vb-4', name: 'Bram', age: 34, photo: null, avatar: 2, lat: 46.02, lng: -122.5, secret: 'Ik win elke quiz met vrienden omdat ik de vragen de avond ervoor al opzoek.' },
  { id: 'vb-5', name: 'Noor', age: 23, photo: null, avatar: 4, lat: 45.64, lng: -122.42, secret: 'Ik heb gezegd dat ik de marathon uitliep. Ik nam halverwege de bus.' },
  { id: 'vb-6', name: 'Felix', age: 52, photo: null, avatar: 3, lat: 45.8, lng: -122.88, secret: 'Het standbeeldje dat al jaren zoek is op kantoor, staat bij mij thuis op de schouw.' },
]

/** Afstand in meter tussen twee plekken { lat, lng }. */
export function metersBetween(a, b) {
  const { east, north } = latLngToMeters(a, b)
  return Math.hypot(east, north)
}

const WINDS = ['noorden', 'noordoosten', 'oosten', 'zuidoosten', 'zuiden', 'zuidwesten', 'westen', 'noordwesten']

/** Drie hints over een begraven dossier, van vaag naar precies. */
export function makeHints({ lat, lng, name, age }) {
  const [first, second] = PLACES
    .map((place) => ({ ...place, meters: metersBetween(place, { lat, lng }) }))
    .sort((a, b) => a.meters - b.meters)
  const { east, north } = latLngToMeters(first, { lat, lng })
  const wind = WINDS[Math.round(Math.atan2(east, north) / (Math.PI / 4) + 8) % 8]
  const rough = Math.round(first.meters / 5000) * 5
  const km = (place) => Math.max(1, Math.round(place.meters / 1000))
  return [
    rough ? `Ongeveer ${rough} km ten ${wind} van ${first.name}.` : `Vlak bij ${first.name}, aan de kant van het ${wind}.`,
    `Begraven door iemand van ${age} jaar. De naam begint met een ${name.trim()[0].toUpperCase()}.`,
    `${km(first)} km van ${first.name} en ${km(second)} km van ${second.name}.`,
  ]
}

/** Alle zaken om te zoeken: { id, lat, lng, hints }. Zonder naam of geheim, die komen pas uit dig(). */
export async function getHints() {
  return CASES.map((c) => ({ id: c.id, lat: c.lat, lng: c.lng, hints: makeHints(c) }))
}

/** Graaft op een plek. Geeft het dossier als je er dicht genoeg bij zit, anders null. */
export async function dig(id, spot) {
  const found = CASES.find((c) => c.id === id)
  if (!found || metersBetween(found, spot) > DIG_METERS) return null
  const { name, age, photo, avatar, secret } = found
  return { name, age, photo, avatar, secret }
}

/** De id's van de zaken die deze bezoeker al gevonden heeft. */
export function getFinds() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY))
    if (Array.isArray(saved)) return saved
  } catch {
    // onleesbaar: val terug op het geheugen
  }
  return memory
}

export function saveFind(id) {
  memory = [...new Set([...getFinds(), id])]
  try {
    localStorage.setItem(KEY, JSON.stringify(memory))
  } catch {
    // privémodus: enkel in het geheugen
  }
}
