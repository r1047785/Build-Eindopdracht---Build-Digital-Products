// Het dossier ("case") van de bezoeker. Voorlopig in localStorage; later komt hier de backend.
import { AVATARS } from './avatars.js'

const KEY = 'flight305.case'
let memory = null // als localStorage geblokkeerd of vol is, onthouden we het dossier tot het herladen

export const LIMITS = { nameMin: 2, nameMax: 24, ageMin: 13, ageMax: 120, secretMin: 10, secretMax: 280 }
const PHOTO_SIZE = 512
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const PHOTO_PREFIX = 'data:image/jpeg;base64,'

/** Controleert een dossier. Geeft { veld: melding } terug; een leeg object betekent: alles in orde. */
export function validateCase({ name, age, photo, avatar, secret }) {
  const L = LIMITS
  const errors = {}
  const n = String(name ?? '').trim()
  const s = String(secret ?? '').trim()
  const a = String(age ?? '').trim()
  if (n.length < L.nameMin || n.length > L.nameMax) errors.name = `Vul een naam in van ${L.nameMin} tot ${L.nameMax} tekens.`
  if (!/^\d+$/.test(a) || +a < L.ageMin || +a > L.ageMax) errors.age = `Vul je leeftijd in als getal, vanaf ${L.ageMin} jaar.`
  if (photo ? !String(photo).startsWith(PHOTO_PREFIX) : !AVATARS[avatar]) errors.photo = 'Kies een foto of een avatar.'
  if (s.length < L.secretMin || s.length > L.secretMax) errors.secret = `Schrijf een geheim van ${L.secretMin} tot ${L.secretMax} tekens.`
  return errors
}

export function saveCase({ name, age, photo, avatar, secret }) {
  memory = { name: name.trim(), age: Number(age), photo: photo || null, avatar, secret: secret.trim() }
  try {
    localStorage.setItem(KEY, JSON.stringify(memory))
  } catch {
    // privémodus of opslag vol: enkel in het geheugen
  }
}

/** Het bewaarde dossier { name, age, photo, avatar, secret }, of null als er nog geen (geldig) is. */
export function getCase() {
  if (memory) return memory
  try {
    const saved = JSON.parse(localStorage.getItem(KEY))
    if (saved && !Object.keys(validateCase(saved)).length) return saved
  } catch {
    // onleesbaar: doe alsof er geen dossier is
  }
  return null
}

/** Verkleint een gekozen foto tot een vierkante JPEG. Hertekenen haalt ook de locatie uit de foto. */
export async function shrinkPhoto(file) {
  if (!PHOTO_TYPES.includes(file.type)) throw new Error('Kies een JPG-, PNG- of WebP-foto.')
  let image
  try {
    image = await createImageBitmap(file)
  } catch {
    throw new Error('Deze foto kan niet gelezen worden. Kies een andere.')
  }
  const side = Math.min(image.width, image.height)
  const size = Math.min(PHOTO_SIZE, side)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d')
  c.fillStyle = '#9a9a9a' // achter doorzichtige PNG's
  c.fillRect(0, 0, size, size)
  c.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, size, size)
  image.close()
  return canvas.toDataURL('image/jpeg', 0.82)
}
