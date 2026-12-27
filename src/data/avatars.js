// Zes zelfgetekende silhouetten, voor wie geen foto wil. Eén tekenfunctie voor het formulier én de polaroid in 3D.

const DARK = '#1b1b1d'

const ellipse = (c, x, y, rx, ry) => {
  c.beginPath()
  c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
  c.fill()
}
const shape = (c, ...points) => {
  c.beginPath()
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  c.closePath()
  c.fill()
}

// Elke avatar tekent zijn kenmerk bovenop hetzelfde hoofd en dezelfde schouders (raster van 100 × 100)
export const AVATARS = [
  { label: 'Hoed', draw: (c) => { ellipse(c, 50, 29, 32, 5); shape(c, [32, 29], [35, 11], [50, 14], [65, 11], [68, 29]) } },
  { label: 'Halflang haar', draw: (c) => { ellipse(c, 50, 36, 23, 22); c.fillRect(27, 36, 46, 26) } },
  { label: 'Pet', draw: (c) => { ellipse(c, 50, 27, 21, 13); shape(c, [50, 25], [84, 30], [82, 34], [48, 34]) } },
  { label: 'Zonnebril', draw: (c) => { ellipse(c, 50, 25, 19, 9); c.fillStyle = '#d8d4ca'; ellipse(c, 42, 39, 7, 5); ellipse(c, 58, 39, 7, 5); c.fillRect(42, 37, 16, 2) } },
  { label: 'Knot', draw: (c) => { ellipse(c, 50, 13, 9, 8); ellipse(c, 50, 30, 20, 13) } },
  { label: 'Kap', draw: (c) => shape(c, [50, 8], [74, 26], [80, 74], [20, 74], [26, 26]) },
]

export function drawAvatar(c, index, size) {
  c.save()
  c.scale(size / 100, size / 100)
  c.fillStyle = '#a9a69d'
  c.fillRect(0, 0, 100, 100)
  c.fillStyle = DARK
  ellipse(c, 50, 40, 18, 22) // hoofd
  c.fillRect(43, 56, 14, 14) // hals
  ellipse(c, 50, 100, 38, 34) // schouders
  AVATARS[index].draw(c)
  c.restore()
}
