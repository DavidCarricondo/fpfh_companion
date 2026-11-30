import { expect, test } from '@playwright/test'
import { saved } from './saved'

test('cerrar y reabrir a mitad de turno no pierde nada', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Nueva campaña' }).click()
  await page.getByLabel('Nombre').fill('Nova Rest')
  await page.getByRole('button', { name: 'Crear' }).click()
  await page.getByRole('link', { name: 'Turno 1' }).click()

  await page.getByRole('switch', { name: '¿Viajas este turno?' }).click()
  await page.getByRole('button', { name: 'Starship Travel Events Table' }).click()
  const panel = page.getByLabel('Panel de tabla')
  await panel.getByLabel('Resultado D100').fill('50')
  await panel.getByLabel('Nota (opcional)').fill('Todo tranquilo')
  await panel.getByRole('button', { name: 'Confirmar' }).click()
  await page.getByLabel('Ocultar no aplicables').check()
  const url = page.url()

  await saved(page)

  await page.reload()
  await expect(page).toHaveURL(url)
  await expect(page.getByRole('switch', { name: '¿Viajas este turno?' })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await expect(
    page.getByRole('checkbox', { name: /Hecho: Tirar D100 en Starship Travel Events/ }),
  ).toBeChecked()
  await expect(page.getByLabel('Ocultar no aplicables')).toBeChecked()

  // Nuevo turno también sobrevive a la recarga.
  await page.getByRole('button', { name: 'Nuevo turno' }).click()
  await page.getByRole('button', { name: /Empezar/ }).click()
  await saved(page)
  await page.reload()
  await expect(page.getByRole('link', { name: 'Turno 2' })).toBeVisible()

  await page.getByRole('link', { name: 'Diario' }).click()
  await expect(page.getByText(/Starship Travel Events Table \(D100=50\)/)).toBeVisible()
  await expect(page.getByText('“Todo tranquilo”')).toBeVisible()
})
