import * as THREE from 'three/webgpu'
import { drawAvatar } from '../data/avatars.js'

const RED = '#b3141b'
const FONT = '"Special Elite", monospace'

/** Breekt tekst af op de breedte van het papier; te lange woorden worden gesplitst. */
export function wrap(c, text, width) {
  const lines = []
  for (const part of text.split('\n')) {
    let line = ''
    for (const word of part.split(' ')) {
      let rest = word
      if (line && c.measureText(`${line} ${rest}`).width <= width) {
        line += ` ${rest}`
        continue
      }
      if (line) lines.push(line)
      while (rest.length > 1 && c.measureText(rest).width > width) {
        let n = rest.length - 1
        while (n > 1 && c.measureText(rest.slice(0, n)).width > width) n--
        lines.push(rest.slice(0, n))
        rest = rest.slice(n)
      }
      line = rest
    }
    lines.push(line)
  }
  return lines
}

/** Een dossier als papier, voor SC 06 (begraven) en SC 07 (opgraven). draw(dossier) tekent enkel als er iets verandert. */
export function createDossierPaper() {
  const paperCanvas = document.createElement('canvas')
  paperCanvas.width = 600
  paperCanvas.height = 848
  const paperTex = new THREE.CanvasTexture(paperCanvas)
  paperTex.colorSpace = THREE.SRGBColorSpace
  paperTex.anisotropy = 8

  let disposed = false
  let drawnFor = ''
  function drawDossier(dossier) {
    const key = JSON.stringify(dossier)
    if (key === drawnFor) return
    drawnFor = key
    const c = paperCanvas.getContext('2d')
    const paint = (photo) => {
      if (disposed || drawnFor !== key) return
      c.fillStyle = '#e8e4da'
      c.fillRect(0, 0, 600, 848)
      c.fillStyle = '#141414'
      c.textBaseline = 'alphabetic'
      c.font = `40px ${FONT}`
      c.fillText('CASE FILE', 48, 84)
      c.fillStyle = RED
      c.font = `24px ${FONT}`
      c.fillText('FLIGHT 305', 420, 84)
      c.fillRect(48, 104, 504, 3)
      if (photo) c.drawImage(photo, 48, 136, 210, 210)
      else {
        c.save()
        c.beginPath()
        c.rect(48, 136, 210, 210) // de schouders lopen anders onder het vak uit
        c.clip()
        c.translate(48, 136)
        drawAvatar(c, dossier.avatar ?? 0, 210)
        c.restore()
      }
      c.fillStyle = '#141414'
      c.font = `22px ${FONT}`
      c.fillText('NAAM', 290, 170)
      c.fillText('LEEFTIJD', 290, 270)
      c.font = `34px ${FONT}`
      c.fillText(dossier.name, 290, 212, 262)
      c.fillText(String(dossier.age), 290, 312)
      c.font = `22px ${FONT}`
      c.fillText('GEHEIM', 48, 400)
      let size = 32
      let lines
      do {
        c.font = `${size}px ${FONT}`
        lines = wrap(c, String(dossier.secret).trim().replace(/\s+/g, ' '), 504)
        size -= 2
      } while (lines.length * (size + 2) * 1.35 > 380 && size > 12)
      lines.forEach((line, i) => c.fillText(line, 48, 448 + i * (size + 2) * 1.35))
      paperTex.needsUpdate = true
    }
    if (!dossier.photo) return paint(null)
    const image = new Image()
    image.onload = () => paint(image)
    image.onerror = () => paint(null)
    image.src = dossier.photo
  }
  document.fonts?.load(`40px ${FONT}`).then(() => {
    if (disposed || !drawnFor) return
    const dossier = JSON.parse(drawnFor)
    drawnFor = ''
    drawDossier(dossier)
  }).catch(() => {})

  return {
    texture: paperTex,
    draw: drawDossier,
    dispose() {
      disposed = true
      paperTex.dispose()
    },
  }
}
