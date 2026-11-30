import { expect, test } from '@playwright/test'
import { saved } from './saved'

test('v2: una tirada de creación construye la hoja, persiste al recargar y se deshace desde el diario', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Nueva campaña' }).click()
  await page.getByLabel('Nombre').fill('Nova Rest')
  await page.getByRole('button', { name: 'Crear' }).click()

  // Crew Type 70 → Primary Alien 30 → K'Erin: el tripulante se crea con su perfil.
  await page.getByRole('button', { name: 'Crew Type Table' }).first().click()
  const panel = page.getByLabel('Panel de tabla')
  await panel.getByLabel('Resultado D100').fill('70')
  await panel.getByRole('button', { name: 'Confirmar' }).click()
  await panel.getByRole('button', { name: /Siguiente/ }).click()
  await panel.getByLabel('Resultado D100').fill('30')
  await panel.getByLabel('Nombre del tripulante nuevo').fill('Krag')
  await panel.getByRole('button', { name: 'Confirmar' }).click()

  await saved(page)

  await page.reload()
  await page.getByRole('link', { name: 'Hoja', exact: true }).click()
  await expect(page.getByRole('heading', { name: /Krag/ })).toBeVisible()
  await expect(page.getByText("K'Erin").first()).toBeVisible()

  await page.getByRole('link', { name: 'Diario' }).click()
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Primary Alien Table' })
    .getByRole('button', { name: 'Deshacer' })
    .click()
  await page.getByRole('link', { name: 'Hoja', exact: true }).click()
  await expect(page.getByText('Aún no hay tripulantes')).toBeVisible()
})
