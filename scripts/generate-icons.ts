/**
 * npm run icons — genera los PNG de la PWA a partir del dibujo de public/favicon.svg.
 * Usa el Chromium de Playwright para rasterizar. Los PNG se versionan en public/.
 */
import { chromium } from '@playwright/test'
import { join } from 'node:path'

const out = join(import.meta.dirname, '..', 'public')

/** Dado de cinco puntos sobre fondo oscuro. `inset` es el margen (0–1) alrededor del dado. */
function svg(rounded: boolean, inset: number): string {
  const s = 64
  const d = s * (1 - 2 * inset)
  const k = d / 36 // el dado original mide 36 de 64
  const o = s * inset
  const dot = (x: number, y: number) =>
    `<circle cx="${o + (x - 14) * k}" cy="${o + (y - 14) * k}" r="${4 * k}" fill="#38bdf8"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}">
  <rect width="${s}" height="${s}" rx="${rounded ? 12 : 0}" fill="#0f172a"/>
  <rect x="${o}" y="${o}" width="${d}" height="${d}" rx="${7 * k}" fill="none" stroke="#38bdf8" stroke-width="${4 * k}"/>
  ${[dot(24, 24), dot(40, 24), dot(32, 32), dot(24, 40), dot(40, 40)].join('\n  ')}
</svg>`
}

const icons = [
  // "any": como el favicon (dado con 14/64 de margen y esquinas redondeadas).
  { file: 'icon-192.png', size: 192, svg: svg(true, 14 / 64) },
  { file: 'icon-512.png', size: 512, svg: svg(true, 14 / 64) },
  // "maskable": fondo a sangre y el dado dentro de la zona segura (80 % central).
  { file: 'icon-maskable-512.png', size: 512, svg: svg(false, 0.25) },
  // iOS redondea solo las esquinas: fondo a sangre.
  { file: 'apple-touch-icon.png', size: 180, svg: svg(false, 0.2) },
]

const browser = await chromium.launch()
try {
  for (const icon of icons) {
    const page = await browser.newPage({ viewport: { width: icon.size, height: icon.size } })
    const img = `data:image/svg+xml;base64,${Buffer.from(icon.svg).toString('base64')}`
    await page.setContent(
      `<html><body style="margin:0;background:transparent"><img src="${img}" width="${icon.size}" height="${icon.size}" style="display:block"></body></html>`,
    )
    await page.screenshot({ path: join(out, icon.file), omitBackground: true })
    await page.close()
    console.log(`✓ public/${icon.file}`)
  }
} finally {
  await browser.close()
}
