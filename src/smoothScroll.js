// Rustig scrollen met muiswiel en touchpad. Vinger, toetsenbord en schermlezer houden het gewone scrollen van de browser.

const MAX_SPEED = 0.6 // hoogste snelheid, in schermhoogtes per seconde
const MAX_LEAD = 0.35 // hoe ver het doel vooruit mag lopen, in schermhoogtes

const FOLLOW = 8 // hoe snel de pagina naar haar doel trekt (hoger = directer)
const LINE_PX = 40 // sommige muizen melden regels in plaats van pixels
const NESTED_MS = 200 // zo lang hoort een naloop nog bij het element waarin je scrolde

const clamp = (v, min, max) => Math.min(Math.max(v, min), max)

/** Kan een element tussen het doelwit en de pagina zelf nog scrollen in deze richting? (bv. het formulier van SC00) */
function canScrollInside(el, delta) {
  for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    if (el.scrollHeight - el.clientHeight < 1 || !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue
    if (delta < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true
  }
  return false
}

/** Start het rustige scrollen. Geeft een functie terug die alles weer opruimt. */
export function startSmoothScroll() {
  const root = document.documentElement
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)')
  let frame = 0 // 0 = staat stil
  let pos = 0
  let target = 0
  let written = 0 // de positie die wij het laatst zetten, zoals de browser ze afrondde
  let speed = 0
  let last = 0
  let nestedAt = -Infinity

  /** Stopt meteen en vergeet het doel. */
  function stop() {
    cancelAnimationFrame(frame)
    frame = 0
    speed = 0
  }

  const locked = () => root.style.overflow === 'hidden' // SC00, SC05 en SC06 zetten de pagina zo vast
  const moved = () => Math.abs(window.scrollY - written) > 2 // iets anders verplaatste de pagina, bv. window.scrollTo

  function tick(now) {
    if (locked() || moved()) return stop()
    const vh = window.innerHeight
    const dt = clamp((now - last) / 1000, 0, 0.05)
    last = now
    const rest = target - pos
    if (Math.abs(rest) < 0.5) return stop()
    const wanted = clamp(rest * FOLLOW, -MAX_SPEED * vh, MAX_SPEED * vh)
    speed += (wanted - speed) * (1 - Math.exp(-dt * 14)) // zacht vertrekken
    pos += clamp(speed * dt, -Math.abs(rest), Math.abs(rest))
    window.scrollTo({ top: pos, behavior: 'instant' })
    written = window.scrollY
    frame = requestAnimationFrame(tick)
  }

  function onWheel(e) {
    if (e.defaultPrevented || e.ctrlKey || e.shiftKey || calm.matches || locked()) return stop() // ctrl = inzoomen
    if (!e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.cancelable) return
    const now = performance.now()
    if (canScrollInside(e.target, e.deltaY) || now - nestedAt < NESTED_MS) {
      nestedAt = now
      return stop()
    }
    e.preventDefault()

    const vh = window.innerHeight
    const delta = e.deltaY * (e.deltaMode === 1 ? LINE_PX : e.deltaMode === 2 ? vh : 1)
    if (frame && moved()) stop()
    if (!frame) {
      pos = target = written = window.scrollY
      last = now
      frame = requestAnimationFrame(tick)
    } else if (delta * (target - pos) < 0) {
      target = pos // andere richting: het oude doel vervalt
      speed = 0
    }
    const end = root.scrollHeight - vh
    target = clamp(clamp(target + delta, pos - MAX_LEAD * vh, pos + MAX_LEAD * vh), 0, end)
  }

  // Wie klikt, tikt of een toets gebruikt, neemt het over: een sprong of gewone scroll mag niet teruggetrokken worden
  const TAKE_OVER = ['pointerdown', 'touchstart', 'keydown']
  window.addEventListener('wheel', onWheel, { passive: false })
  for (const type of TAKE_OVER) window.addEventListener(type, stop, { passive: true, capture: true })

  return () => {
    stop()
    window.removeEventListener('wheel', onWheel)
    for (const type of TAKE_OVER) window.removeEventListener(type, stop, { capture: true })
  }
}
