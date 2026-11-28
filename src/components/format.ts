/** "p. 76" · "p. 70–72" · "p. 23, 94" · "p. 59–60, 94": las páginas seguidas se agrupan. */
export function formatPages(page: number | number[]): string {
  if (!Array.isArray(page)) return `p. ${page}`
  const runs: [number, number][] = []
  for (const p of page) {
    const last = runs[runs.length - 1]
    if (last && p === last[1] + 1) last[1] = p
    else runs.push([p, p])
  }
  return `p. ${runs.map(([a, b]) => (a === b ? String(a) : `${a}–${b}`)).join(', ')}`
}

/** "41–45" o "7" */
export function formatRange(range: [number, number]): string {
  return range[0] === range[1] ? String(range[0]) : `${range[0]}–${range[1]}`
}
