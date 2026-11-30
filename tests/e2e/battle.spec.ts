import { expect, test, type Locator, type Page } from '@playwright/test'
import { saved } from './saved'

/** Copia de seguridad con una tripulación de 6 para no tener que crearla a mano. */
function backup() {
  const now = '2026-11-30T10:00:00.000Z'
  const crew = ['Flint', 'Shi', 'Tank', 'Nada', 'Twitch', 'Simon'].map((name, i) => ({
    id: `c${i}`,
    name,
    isLeader: i === 0,
    type: 'human',
    species: 'Baseline Human',
    stats: { reactions: 1, speed: 4, combat: 0, toughness: 3, savvy: i === 3 ? 1 : 0, luck: i === 0 ? 1 : 0 },
    xp: 0,
    upgradesBought: 0,
    equipment: [{ id: `w${i}`, name: 'Hand gun', kind: 'weapon', damaged: false }],
    sickBayTurns: 0,
    training: [],
    status: 'active',
  }))
  return {
    app: 'fpc',
    schemaVersion: 3,
    exportedAt: now,
    campaign: {
      id: 'e2e-battle',
      name: 'Nova Rest',
      createdAt: now,
      updatedAt: now,
      schemaVersion: 2,
      turn: 1,
      settings: {
        crewSize: 6,
        difficulty: 'normal',
        storyTrack: false,
        battleEvents: true,
        automation: true,
      },
      credits: 10,
      storyPoints: 3,
      crew,
      stash: [],
      worlds: [],
      rivals: [],
      patrons: [],
      rumors: 0,
      invadedWorlds: [],
      starsOfTheStory: {
        timeToGo: false,
        lookedWorse: false,
        mate: false,
        luckyShot: false,
        rainyDay: false,
      },
      victoryProgress: {},
    },
    turnProgress: [],
    log: [],
    battles: [],
  }
}

const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true })

async function rollTable(page: Page, table: string, total: string) {
  const p = region(page, table)
  await p.getByLabel(/^Resultado D(100|10|6)$/).fill(total)
  await p.getByRole('button', { name: 'Confirmar' }).click()
}

async function rollDice(p: Locator, dice: string[]) {
  const total = p.getByLabel(/^Resultado /)
  if (await total.count()) await p.getByRole('button', { name: 'Dado a dado' }).click()
  for (let i = 0; i < dice.length; i++) await p.getByLabel(`Dado ${i + 1} de ${dice.length}`).fill(dice[i]!)
  await p.getByRole('button', { name: 'Confirmar' }).click()
}

test('v3: Opportunity completa en menos de 2 minutos, seis rondas sin perder la cuenta, moral y post-batalla', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await page.getByLabel('Archivo de copia de seguridad').setInputFiles({
    name: 'nova.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(backup())),
  })
  await page.getByRole('link', { name: 'Turno', exact: true }).click()
  await page.getByRole('tab', { name: /Batalla/ }).click()
  await page.getByRole('link', { name: /Asistente de batalla/ }).click()

  // --- Preparación (criterio 1) ------------------------------------------------------------------
  const started = Date.now()
  await page.getByRole('button', { name: 'Preparar la batalla' }).click()
  await rollTable(page, 'Deployment Conditions', '32')
  await rollTable(page, 'Notable Sights', '74')
  await rollTable(page, 'Opportunity Mission Objectives', '9')
  await rollTable(page, 'Enemy Encounter Category Table', '40')
  await region(page, 'Enemy Encounter Category Table')
    .getByRole('button', { name: /Siguiente/ })
    .click()
  await rollTable(page, 'Hired Muscle', '55')
  await rollDice(region(page, 'Number of Opponents'), ['3', '5'])
  await rollTable(page, 'Enemy Weapons: Weapon 2', '3')
  await rollTable(page, 'Enemy Weapons: Specialist B', '6')
  await rollDice(region(page, 'Unique Individual'), ['3', '4'])
  await page.getByRole('button', { name: 'Generar la fuerza enemiga' }).click()
  await expect(page.getByRole('article', { name: /^Feral Mercenaries \d$/ })).toHaveCount(7)
  await expect(page.getByText('Lugarteniente', { exact: true })).toHaveCount(1)
  await expect(page.getByText('Especialista', { exact: true })).toHaveCount(2)
  await page.getByRole('button', { name: 'Confirmar tripulación' }).click()
  await rollDice(region(page, 'Seize the Initiative'), ['2', '3'])
  await page.getByRole('button', { name: 'Empezar la batalla →' }).click()
  expect(Date.now() - started).toBeLessThan(120_000)
  await page.screenshot({ path: 'test-results/battle-round.png' })

  // --- Seis rondas (criterio 2) -------------------------------------------------------------------
  const crew = ['Flint', 'Shi', 'Tank', 'Nada', 'Twitch', 'Simon']
  for (let round = 1; round <= 6; round++) {
    await expect(page.getByRole('region', { name: 'Ronda' }).getByRole('paragraph')).toHaveText(
      `Ronda ${round}`,
    )
    const dice = page.getByRole('group', { name: 'Dados de Reacción' })
    // Un 1 (rápida) y cinco 6 (lentas).
    for (const d of ['1', '6', '6', '6', '6', '6'])
      await dice.getByRole('button', { name: `Dados de Reacción: añadir ${d}` }).click()
    for (const name of crew) {
      await page.getByRole('radiogroup', { name: 'Dados sin asignar' }).getByRole('radio').first().click()
      await page.getByRole('button', { name: new RegExp(`^${name}`) }).click()
    }
    await page.getByRole('button', { name: /Acciones rápidas →/ }).click()
    await page.getByRole('button', { name: 'Flint', pressed: false }).click()
    await page.getByRole('button', { name: /Acciones del enemigo →/ }).click()
    // Todos los enemigos activos actúan.
    const pending = page
      .getByRole('region', { name: 'Acciones del enemigo' })
      .getByRole('button', { pressed: false })
    while ((await pending.count()) > 0) await pending.first().click()
    await page.getByRole('button', { name: /Acciones lentas →/ }).click()
    for (const name of crew.slice(1)) await page.getByRole('button', { name, pressed: false }).click()

    // En las rondas 1 y 2, Flint abate a un enemigo; en la 3, a tres (moral con 0, 1 y 3 bajas).
    const kills = round <= 2 ? 1 : round === 3 ? 3 : 0
    for (let k = 0; k < kills; k++) {
      const target = page
        .getByRole('region', { name: 'Enemigos' })
        .getByRole('listitem')
        .filter({ has: page.getByRole('button', { name: 'Baja' }) })
        .filter({ hasNot: page.getByText('Lugarteniente') })
        .first()
      await target.getByRole('button', { name: 'Baja' }).click()
      await target.getByRole('group').getByRole('button', { name: 'Flint' }).click()
    }
    await page.getByRole('button', { name: /Fase final →/ }).click()
    const morale = page.getByRole('region', { name: 'Moral del enemigo' })
    await expect(morale).toContainText(`Dados de moral: ${kills}`)
    if (kills === 0) {
      await morale.getByRole('button', { name: 'Sin chequeo de moral: anotar' }).click()
    } else {
      // Dados fuera del rango de Panic (1-2): nadie huye.
      for (let k = 0; k < kills; k++)
        await morale.getByRole('button', { name: 'Dados de moral: añadir 5' }).click()
      await morale.getByRole('button', { name: 'Aplicar la moral' }).click()
    }
    if (round === 2 || round === 4) {
      // Battle Events al final de las rondas 2 y 4.
      await rollTable(page, 'Battle Events', '90')
    }
    if (round < 6) await page.getByRole('button', { name: `Ronda ${round + 1} →` }).click()
  }

  // Cinco bajas en seis rondas, una sola "primera baja".
  await expect(page.getByRole('region', { name: 'Enemigos' }).getByText(/^Baja \(r\./)).toHaveCount(5)

  // --- Cierre y post-batalla (criterio 4) -------------------------------------------------------
  await saved(page)
  await page.reload()
  await expect(page.getByRole('region', { name: 'Ronda' }).getByRole('paragraph')).toHaveText('Ronda 6')
  await page.getByRole('button', { name: 'Terminar la batalla antes…' }).click()
  await page.getByRole('button', { name: 'La tripulación abandona el campo' }).click()
  await expect(page.getByText(/Flint: \+3 XP/)).toBeVisible()
  await page.getByRole('button', { name: 'Cerrar la batalla y pasar a la post-batalla' }).click()
  await page.getByRole('link', { name: 'Ir a la post-batalla →' }).click()
  await expect(page.getByRole('region', { name: 'Para la post-batalla' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Para la post-batalla' })).toContainText('Paga: 1D6 créditos')

  await page.getByRole('link', { name: 'Diario' }).click()
  await page.getByText(/⚔ Batalla: Feral Mercenaries/).click()
  await expect(page.getByRole('region', { name: 'Ronda 3' })).toContainText('Moral (ronda 3)')
})
