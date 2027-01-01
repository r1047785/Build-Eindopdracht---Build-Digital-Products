/** Scrollvoortgang (0 → 1) door een sectie die hoger is dan het scherm. */
export function sectionProgress(el) {
  const rect = el.getBoundingClientRect()
  const range = rect.height - window.innerHeight
  return range > 0 ? Math.min(Math.max(-rect.top / range, 0), 1) : 0
}

/** Minuten sinds middernacht → "17:39" */
export function clockTime(minutes) {
  const m = Math.round(minutes)
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}
