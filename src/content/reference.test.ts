import { describe, expect, it } from 'vitest'
import { getTable, tables } from './index'
import {
  findItemRef,
  itemReferences,
  itemSummary,
  normalizeItemName,
  parseStat,
  speciesProfiles,
} from '../engine/reference'

describe('referencia de especies y equipo', () => {
  it('parseStat lee los valores del libro', () => {
    expect(parseStat('+1')).toBe(1)
    expect(parseStat('4"')).toBe(4)
    expect(parseStat('+0 (forever)')).toBe(0)
    expect(parseStat('-1')).toBe(-1)
    expect(parseStat(3)).toBe(3)
    expect(parseStat('—')).toBeNaN()
    // Regresión: el signo no debe comerse el primer dígito.
    expect(parseStat('12')).toBe(12)
    expect(parseStat('−2')).toBe(-2)
  })

  it('perfiles: Baseline Human, Bot, Primary Aliens y Strange Characters (con "As Baseline Human")', () => {
    const all = speciesProfiles(tables)
    const by = (n: string) => all.find((s) => s.species === n)
    expect(by('Baseline Human')).toMatchObject({
      type: 'human',
      stats: { reactions: 1, speed: 4, combat: 0, toughness: 3, savvy: 0, luck: 0 },
    })
    expect(by('Bot')).toMatchObject({
      type: 'bot',
      stats: { reactions: 2, combat: 1, toughness: 4, savvy: 2 },
    })
    expect(by("K'Erin")).toMatchObject({ type: 'primary-alien', stats: { toughness: 4 } })
    expect(by('Hulker')).toMatchObject({ type: 'strange', stats: { combat: 1, toughness: 5 } })
    // Las filas sin perfil propio que remiten al humano básico lo heredan.
    expect(by('Mutant')?.stats).toEqual(by('Baseline Human')?.stats)
    // Todas las filas de Primary Alien y Strange Character tienen perfil.
    expect(all.filter((s) => s.tableId === 'primary-alien')).toHaveLength(
      getTable('primary-alien')!.rows.length,
    )
    expect(all.filter((s) => s.tableId === 'strange-character')).toHaveLength(
      getTable('strange-character')!.rows.length,
    )
  })

  it('objetos: nombres equivalentes y tipo según la tabla', () => {
    const refs = itemReferences(tables)
    expect(normalizeItemName('Hand Gun')).toBe(normalizeItemName('Handgun'))
    expect(findItemRef(refs, 'Dueling Pistol')?.name).toBe('Duelling pistol')
    expect(findItemRef(refs, 'Brutal Melee Weapon')).toMatchObject({ kind: 'weapon' })
    expect(findItemRef(refs, 'Combat Armor')).toMatchObject({ kind: 'gear', tableId: 'protective-devices' })
    expect(findItemRef(refs, 'Stim-pack')).toMatchObject({ kind: 'consumable' })
    expect(findItemRef(refs, 'nada')).toBeUndefined()
    const handgun = findItemRef(refs, 'Handgun')!
    expect(itemSummary(handgun, getTable('weapons'))).toBe('12" · Shots 1 · Damage 0 · Pistol')
  })

  it('todas las armas de las tablas de creación tienen perfil', () => {
    const refs = itemReferences(tables)
    for (const id of ['low-tech-weapon', 'military-weapon', 'high-tech-weapon']) {
      for (const row of getTable(id)!.rows) expect(findItemRef(refs, row.result), row.result).toBeDefined()
    }
  })
})
