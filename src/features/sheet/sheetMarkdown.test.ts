import { describe, expect, it } from 'vitest'
import { emptySheet, emptyStats, type Character } from '../../engine/campaign'
import type { Campaign } from '../../store/types'
import { SHEET_SECTIONS, sheetFileName, sheetToMarkdown, type SheetSection } from './sheetMarkdown'

const twitch: Character = {
  id: 'ch1',
  name: 'Twitch',
  isLeader: true,
  type: 'primary-alien',
  species: "K'Erin",
  background: 'Mining Colony',
  stats: { ...emptyStats(), reactions: 1, speed: 4, combat: 1, toughness: 4 },
  xp: 3,
  upgradesBought: 0,
  equipment: [{ id: 'i1', name: 'Hand gun', kind: 'weapon', damaged: true }],
  sickBayTurns: 0,
  training: [],
  status: 'active',
  notes: 'Le debe dinero a todos',
}

const campaign: Campaign = {
  id: 'c1',
  name: 'Nova Rest',
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-01T10:00:00.000Z',
  schemaVersion: 3,
  turn: 7,
  settings: { crewSize: 6, difficulty: 'normal', storyTrack: false, battleEvents: false, automation: true },
  ...emptySheet(),
  credits: 12,
  storyPoints: 3,
  rumors: 1,
  crew: [
    twitch,
    { ...twitch, id: 'ch2', name: 'Simon', isLeader: false, status: 'dead', equipment: [], notes: undefined },
  ],
  worlds: [{ id: 'w1', name: 'Kessel', traits: ['Busy markets'], licence: 'required', invaded: false }],
  currentWorldId: 'w1',
  rivals: [{ id: 'r1', name: '', enemyType: 'Punks', worldId: 'w1', tracked: true }],
}

const all = new Set<SheetSection>(SHEET_SECTIONS.map((s) => s.id))
const exportedAt = new Date(2026, 11, 9)

describe('sheetToMarkdown', () => {
  it('con todas las secciones: cabecera, recursos, tripulación, mundos…', () => {
    const md = sheetToMarkdown(campaign, all, exportedAt)
    expect(md).toContain(
      '# Nova Rest — Hoja de campaña\n\n_Exportado el 9 de diciembre de 2026 · Turno 7 · Dificultad Normal_',
    )
    expect(md).toContain('## Recursos\n\n- Créditos: 12\n- Puntos de historia: 3\n- Rumors: 1')
    expect(md).toContain("### ★ Twitch\n\nK'Erin (Primary Alien) · En activo · Líder")
    expect(md).toContain('| 1 | 4" | +1 | 4 | +0 | 0 | 3 |')
    expect(md).toContain('- Hand gun (dañado) — Arma · 12" · Shots 1 · Damage 0 · Pistol')
    expect(md).toContain('### Bajas y marchados\n\n#### Simon')
    expect(md).toContain('## Nave\n\n_Sin nave._')
    expect(md).toContain('- Punks · Kessel · Rastreado')
    expect(md).toContain('### Kessel (mundo actual)\n\n- Licencia: requerida')
    expect(md).toContain("- It's time to go!: disponible")
    // Orden de las secciones: el de las pestañas.
    const order = [
      '## Recursos',
      '## Tripulación',
      '## Nave',
      '## Stash',
      '## Contactos',
      '## Mundos',
      '## Progreso',
    ]
    const at = order.map((h) => md.indexOf(h))
    expect(at).toEqual([...at].sort((a, b) => a - b))
    expect(at.every((i) => i >= 0)).toBe(true)
  })

  it('solo las secciones marcadas', () => {
    const md = sheetToMarkdown(campaign, new Set<SheetSection>(['worlds']), exportedAt)
    expect(md).toContain('## Mundos')
    expect(md).not.toContain('## Recursos')
    expect(md).not.toContain('## Tripulación')
  })

  it('nombre de archivo', () => {
    expect(sheetFileName(campaign, exportedAt)).toBe('hoja-nova-rest-2026-12-09.md')
  })
})
