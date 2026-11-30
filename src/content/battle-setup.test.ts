/**
 * Preparación de batalla contra el contenido real (tablas de enemigos y armas, p.92-107).
 */
import { describe, expect, it } from 'vitest'
import {
  buildForce,
  crewCombatant,
  crewWarnings,
  deploymentPlan,
  eligibleCrew,
  enemyCount,
  enemyTypeFromRow,
  parsePanic,
  parseWeaponCode,
  specialistCount,
  specialistTableId,
  splitWeapons,
  uniqueFromRow,
  weaponTableId,
} from '../engine/battleSetup'
import { character, item } from '../engine/fixtures'
import { getTable } from '.'

const row = (tableId: string, result: string) => {
  const r = getTable(tableId)!.rows.find((x) => x.result === result)
  if (!r) throw new Error(`${tableId}: no hay ${result}`)
  return r
}

let n = 0
const newId = () => `id-${++n}`

describe('tipo de enemigo desde su fila', () => {
  it('Gangers: perfil, Panic, IA y código de armas', () => {
    const e = enemyTypeFromRow('criminal-elements', row('criminal-elements', 'Gangers'))
    expect(e).toMatchObject({
      name: 'Gangers',
      ai: 'A',
      panic: [1, 2],
      numbers: 2,
      speed: 4,
      combat: 0,
      toughness: 3,
      weapons: '1 A',
      seizeMod: 0,
      fearless: false,
    })
  })

  it('reglas que cambian la contabilidad: Careless, Alert, Fearless, Stubborn, Invasion Threat, salvación', () => {
    expect(enemyTypeFromRow('criminal-elements', row('criminal-elements', 'Punks')).seizeMod).toBe(1)
    expect(enemyTypeFromRow('criminal-elements', row('criminal-elements', 'Gene Renegades')).seizeMod).toBe(
      -1,
    )
    expect(enemyTypeFromRow('hired-muscle', row('hired-muscle', 'War Bots'))).toMatchObject({
      fearless: true,
      panic: [0, 0],
      save: 5,
    })
    expect(enemyTypeFromRow('criminal-elements', row('criminal-elements', 'Anarchists')).stubborn).toBe(true)
    expect(enemyTypeFromRow('roving-threats', row('roving-threats', 'Converted Acquisition'))).toMatchObject({
      invasionThreat: true,
      save: 6,
    })
    // "become Fearless" (Dogged) no es Fearless desde el principio.
    expect(enemyTypeFromRow('interested-parties', row('interested-parties', 'Isolationists')).fearless).toBe(
      false,
    )
  })

  it('todas las filas de las subtablas de enemigos se leen con una IA y un Panic válidos', () => {
    for (const id of ['criminal-elements', 'hired-muscle', 'interested-parties', 'roving-threats']) {
      for (const r of getTable(id)!.rows) {
        const e = enemyTypeFromRow(id, r)
        expect(r.fields?.ai, `${id}: ${r.result}`).toBe(e.ai)
        expect(e.toughness, `${id}: ${r.result}`).toBeGreaterThan(0)
        const code = parseWeaponCode(e.weapons)
        if (code) {
          expect(getTable(weaponTableId(code))).toBeDefined()
          expect(getTable(specialistTableId(code))).toBeDefined()
        }
      }
    }
  })
})

describe('número y composición (p.92-93)', () => {
  it('número final, Especialistas y Lugarteniente', () => {
    expect(enemyCount(7, 'normal')).toBe(7)
    expect(enemyCount(5, 'easy')).toBe(4)
    expect(enemyCount(0, 'normal')).toBe(1)
    expect([1, 2, 3, 6, 7].map((k) => specialistCount(k, 'normal'))).toEqual([0, 0, 1, 1, 2])
    expect(specialistCount(3, 'insanity')).toBe(2)
  })

  it('Opportunity con 7 Feral Mercenaries: 2 Especialistas, Lugarteniente con Blade y +1 Combat (ejemplo p.111)', () => {
    const enemy = enemyTypeFromRow('hired-muscle', row('hired-muscle', 'Feral Mercenaries'))
    const force = buildForce({
      enemy,
      count: 7,
      difficulty: 'normal',
      weapon: 'Military rifle',
      specialistWeapon: 'Rattle gun',
      newId,
    })
    expect(force).toHaveLength(7)
    expect(force.filter((f) => f.role === 'specialist').map((f) => f.profile.weapons)).toEqual([
      ['Rattle gun'],
      ['Rattle gun'],
    ])
    const lt = force.find((f) => f.role === 'lieutenant')!
    expect(lt.profile).toMatchObject({ combat: 1, weapons: ['Military rifle', 'Blade'] })
    expect(lt.fearless).toBe(true)
    expect(force.filter((f) => !f.role)).toHaveLength(4)
  })

  it('Aggressive con Combat Skill > +0 llevan además un Blade (p.104)', () => {
    const raiders = enemyTypeFromRow('criminal-elements', row('criminal-elements', 'Raiders'))
    const force = buildForce({ enemy: raiders, count: 2, difficulty: 'normal', weapon: 'Handgun', newId })
    expect(force[0]!.profile.weapons).toEqual(['Handgun', 'Blade'])
    // "Scrap pistol + Blade": no se duplica.
    expect(splitWeapons('Scrap pistol + Blade')).toEqual(['Scrap pistol', 'Blade'])
    expect(
      buildForce({
        enemy: raiders,
        count: 1,
        difficulty: 'normal',
        weapon: 'Scrap pistol + Blade',
        newId,
      })[0]!.profile.weapons,
    ).toEqual(['Scrap pistol', 'Blade'])
  })

  it('animales: el Lugarteniente es jefe de manada (+1 Combat Skill, sin Blade)', () => {
    const swarm = enemyTypeFromRow('roving-threats', row('roving-threats', 'Swarm Brood'))
    const force = buildForce({ enemy: swarm, count: 5, difficulty: 'normal', weapon: swarm.weapons, newId })
    const lt = force.find((f) => f.role === 'lieutenant')!
    expect(lt.profile.weapons).toEqual(['Claws (Damage +1)'])
    expect(lt.profile.combat).toBe(swarm.combat + 1)
  })
})

describe('Unique Individuals (p.105-107)', () => {
  const gangers = () => enemyTypeFromRow('criminal-elements', row('criminal-elements', 'Gangers'))

  it('filas plantilla: "-" toma el valor del enemigo y los signos son relativos', () => {
    const boss = uniqueFromRow(row('unique-individuals', 'Enemy Boss'), gangers(), newId)
    expect(boss.profile).toMatchObject({ speed: 4, combat: 1, toughness: 4, ai: 'A', luck: 1 })
    expect(boss).toMatchObject({ role: 'unique', fearless: true, boss: true })
    expect(boss.profile.weapons).toEqual(['Hand Cannon', 'Brutal Melee'])
    const bruiser = uniqueFromRow(row('unique-individuals', 'Enemy Bruiser'), gangers(), newId)
    expect(bruiser.profile).toMatchObject({ toughness: 4, ai: 'G', combat: 0 })
  })

  it('filas completas: valores absolutos', () => {
    const killer = uniqueFromRow(row('unique-individuals', 'Hired Killer'), gangers(), newId)
    expect(killer.profile).toMatchObject({ speed: 5, combat: 1, toughness: 5, ai: 'A', luck: 1 })
    expect(killer.boss).toBeUndefined()
  })
})

describe('despliegue y tripulación', () => {
  it('grupos por IA (p.111)', () => {
    expect(deploymentPlan('A', 6).groups).toEqual([6])
    expect(deploymentPlan('T', 7)).toMatchObject({ groups: [3, 2, 2], groupGap: 8 })
    expect(deploymentPlan('C', 5)).toMatchObject({ groups: [3, 2], groupGap: 6 })
    expect(deploymentPlan('B', 5).groups).toEqual([2, 2, 1])
  })

  it('tripulación: Sick Bay fuera, aviso sin arma y máximo de la campaña', () => {
    const a = character('a', 'Ana', { equipment: [item('w', 'Handgun', { kind: 'weapon' })] })
    const b = character('b', 'Bo', { status: 'sick-bay' })
    const c = character('c', 'Cy', { species: 'Feral', type: 'primary-alien' })
    expect(eligibleCrew([a, b, c]).map((x) => x.id)).toEqual(['a', 'c'])
    expect(crewWarnings([a, c], 1, { kind: 'opportunity' })).toEqual([
      'Como mucho 1 tripulantes (tamaño de campaña, p.63).',
      'Cy va sin arma.',
    ])
    expect(crewCombatant(c)).toMatchObject({ feral: true, profile: { weapons: [] } })
    expect(crewCombatant(a).profile.weapons).toEqual(['Handgun'])
    expect(crewCombatant(character('s', 'S', { species: 'Soulless' })).profile.save).toBe(6)
  })

  it('Panic de las tablas', () => {
    expect(parsePanic('1-3')).toEqual([1, 3])
    expect(parsePanic('1')).toEqual([1, 1])
    expect(parsePanic('0')).toEqual([0, 0])
  })
})

describe('ajustes del escenario al número de enemigos', () => {
  it('final de Quest, Defend, Brought friends, Invasion y Small encounter', async () => {
    const { scenarioNumbersMod } = await import('../engine/battleSetup')
    expect(scenarioNumbersMod({ kind: 'quest', questFinale: true, objective: 'Defend' })).toEqual({
      value: 1,
      parts: ['+1 final de Quest'],
    })
    expect(scenarioNumbersMod({ kind: 'opportunity', questFinale: false, objective: 'Defend' }).value).toBe(1)
    expect(
      scenarioNumbersMod({ kind: 'rival', questFinale: false, rivalAttack: 'Brought friends' }).value,
    ).toBe(1)
    expect(scenarioNumbersMod({ kind: 'invasion', questFinale: false }).value).toBe(2)
    expect(scenarioNumbersMod({ kind: 'patron', questFinale: false, deployment: 'Small encounter' })).toEqual(
      {
        value: -1,
        parts: ['−1 Small encounter'],
      },
    )
  })
})
