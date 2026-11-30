import { expect, type Page } from '@playwright/test'

/**
 * Espera a que no queden escrituras pendientes en IndexedDB (`<html data-saving="false">`).
 * Hay que llamarla antes de recargar: si no, la recarga puede cortar la última escritura.
 */
export async function saved(page: Page): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('data-saving', 'false')
}
