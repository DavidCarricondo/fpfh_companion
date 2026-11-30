import { expect, test } from '@playwright/test'
import { saved } from './saved'

test('en modo avión la app abre, guarda y exporta (N1.1)', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Campañas' })).toBeVisible()
  // Espera a que el service worker haya precargado todo y controle la página.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await saved(page)
  await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)

  await context.setOffline(true)
  await saved(page)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Campañas' })).toBeVisible()

  // Guarda…
  await page.getByRole('button', { name: 'Nueva campaña' }).click()
  await page.getByLabel('Nombre').fill('Modo avión')
  await page.getByRole('button', { name: 'Crear' }).click()
  await page.getByRole('link', { name: 'Diario' }).click()
  await page.getByLabel('Nueva nota').fill('Sin red')
  await page.getByRole('button', { name: 'Añadir nota' }).click()

  // …exporta…
  const [md] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exportar Markdown' }).click(),
  ])
  expect(md.suggestedFilename()).toMatch(/^diario-modo-avion-.*\.md$/)
  const [json] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exportar JSON' }).click(),
  ])
  expect(json.suggestedFilename()).toMatch(/^fpc-backup-modo-avion-.*\.json$/)

  // …y sigue ahí tras recargar sin red.
  await saved(page)
  await page.reload()
  await expect(page.getByText('Sin red')).toBeVisible()
  // La biblioteca de tablas también funciona.
  await page.getByRole('link', { name: 'Tablas' }).click()
  await expect(page.getByText('Injury Table', { exact: true })).toBeVisible()
})
