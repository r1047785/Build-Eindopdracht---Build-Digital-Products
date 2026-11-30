/** Scrollvoortgang (0 → 1) door een sectie die hoger is dan het scherm. */
export function sectionProgress(el) {
  const rect = el.getBoundingClientRect()
  const range = rect.height - window.innerHeight
  return range > 0 ? Math.min(Math.max(-rect.top / range, 0), 1) : 0
}
