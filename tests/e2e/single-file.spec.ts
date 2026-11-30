import { expect, test } from '@playwright/test'
import { saved } from './saved'
import { execSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const file = join(import.meta.dirname, '..', '..', 'dist-single', 'index.html')

test.beforeAll(() => {
  execSync('npm run build:single', { stdio: 'ignore' })
})

test('el build de archivo único abre desde file://, sin recursos externos, y guarda', async ({ page }) => {
  expect(existsSync(file)).toBe(true)
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  await page.goto(pathToFileURL(file).href)
  await expect(page.getByRole('heading', { name: 'Campañas' })).toBeVisible()
  // Todo va dentro del HTML: la única petición es el propio archivo.
  expect(requests.filter((u) => !u.startsWith('data:'))).toEqual([pathToFileURL(file).href])

  await page.getByRole('button', { name: 'Nueva campaña' }).click()
  await page.getByLabel('Nombre').fill('Sin servidor')
  await page.getByRole('button', { name: 'Crear' }).click()
  await expect(page.getByRole('heading', { name: 'Sin servidor' })).toBeVisible()
  await saved(page)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Sin servidor' })).toBeVisible()
})
