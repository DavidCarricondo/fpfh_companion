/**
 * Operaciones sobre la hoja de campaña (spec F2.2). Toda edición manual, efecto de tabla (M7)
 * o automatismo (M8) se expresa como una lista de `SheetOp`: así hay una sola forma de cambiar
 * el estado, una sola forma de describirlo en el diario y una sola forma de deshacerlo.
 *
 * Puro: los ids de las entidades nuevas llegan ya creados dentro de la operación.
 */
import type { Draft } from 'immer'
import {
  STAT_IDS,
  type CampaignSettings,
  type CampaignSheet,
  type Character,
  type Item,
  type JobOffer,
  type Patron,
  type Quest,
  type Rival,
  type Ship,
  type StarOfTheStory,
  type StatId,
  type Stats,
  type VictoryCounter,
  type World,
  UNDETERMINED,
} from './campaign'
import { produceWithStatePatch, type StatePatch } from './patches'

export type Counter = 'credits' | 'storyPoints' | 'rumors'
export type CharacterCounter = StatId | 'xp' | 'sickBayTurns' | 'upgradesBought'
export type ShipCounter = 'hullDamage' | 'debt' | 'hullMax'

export type CharacterPatch = Partial<Omit<Character, 'id' | 'equipment' | 'stats'>> & {
  stats?: Partial<Stats>
}

export type SheetOp =
  | { op: 'setCounter'; counter: Counter; value: number }
  | { op: 'adjustCounter'; counter: Counter; amount: number }
  | { op: 'setShip'; ship: Ship | null }
  | { op: 'updateShip'; patch: Partial<Ship> }
  | { op: 'adjustShip'; field: ShipCounter; amount: number }
  | { op: 'addCharacter'; character: Character }
  | { op: 'updateCharacter'; id: string; patch: CharacterPatch }
  | { op: 'adjustCharacter'; id: string; field: CharacterCounter; amount: number }
  | { op: 'removeCharacter'; id: string }
  /** Sin `to`: al Stash. */
  | { op: 'addItem'; item: Item; to?: string }
  | { op: 'moveItem'; itemId: string; to?: string }
  | { op: 'updateItem'; itemId: string; patch: Partial<Omit<Item, 'id'>> }
  | { op: 'removeItem'; itemId: string }
  | { op: 'addWorld'; world: World; makeCurrent?: boolean }
  | { op: 'updateWorld'; id: string; patch: Partial<Omit<World, 'id'>> }
  | { op: 'removeWorld'; id: string }
  | { op: 'setCurrentWorld'; id: string }
  | { op: 'addRival'; rival: Rival }
  | { op: 'updateRival'; id: string; patch: Partial<Omit<Rival, 'id'>> }
  | { op: 'removeRival'; id: string }
  | { op: 'addPatron'; patron: Patron }
  | { op: 'updatePatron'; id: string; patch: Partial<Omit<Patron, 'id'>> }
  | { op: 'removePatron'; id: string }
  | { op: 'addJob'; job: JobOffer }
  | { op: 'updateJob'; id: string; patch: Partial<Omit<JobOffer, 'id'>> }
  | { op: 'removeJob'; id: string }
  | { op: 'setQuest'; quest: Quest | null }
  | { op: 'setInvaded'; worldId: string; warBonus: number | null }
  | { op: 'setStar'; star: StarOfTheStory; used: boolean }
  | { op: 'setFlavor'; flavor: { metThrough: string; characterizedAs: string } | null }
  | { op: 'adjustVictory'; counter: VictoryCounter; amount: number }
  | { op: 'updateSettings'; patch: Partial<CampaignSettings> }

export class SheetError extends Error {
  override name = 'SheetError'
}

// --- Etiquetas -----------------------------------------------------------------------------

export const STAT_LABELS: Record<StatId, string> = {
  reactions: 'Reactions',
  speed: 'Speed',
  combat: 'Combat Skill',
  toughness: 'Toughness',
  savvy: 'Savvy',
  luck: 'Luck',
}

const COUNTER_LABELS: Record<Counter, string> = {
  credits: 'Créditos',
  storyPoints: 'Puntos de historia',
  rumors: 'Quest Rumors',
}

const CHAR_COUNTER_LABELS: Record<CharacterCounter, string> = {
  ...STAT_LABELS,
  xp: 'XP',
  sickBayTurns: 'Sick Bay',
  upgradesBought: 'mejoras',
}

const SHIP_LABELS: Record<ShipCounter, string> = {
  hullDamage: 'daño de casco',
  debt: 'deuda',
  hullMax: 'Hull Points',
}

export const STATUS_LABELS: Record<Character['status'], string> = {
  active: 'En activo',
  'sick-bay': 'Sick Bay',
  suspended: 'Suspendido',
  dead: 'Muerto',
  left: 'Se marchó',
}

export const VICTORY_LABELS: Record<VictoryCounter, string> = {
  battlesWon: 'batallas ganadas',
  questsCompleted: 'Quests completadas',
  uniqueKills: 'Unique Individuals abatidos',
}

export const STAR_LABELS: Record<StarOfTheStory, string> = {
  timeToGo: "It's time to go!",
  lookedWorse: 'Looked worse than it was!',
  mate: 'Did you ever meet my mate?',
  luckyShot: 'Lucky shot!',
  rainyDay: 'Rainy day fund!',
}

/** "+1", "4\"", "3": como aparece en el libro. */
export function formatStat(stat: StatId, value: number): string {
  if (stat === 'speed') return `${value}"`
  if (stat === 'combat' || stat === 'savvy') return value >= 0 ? `+${value}` : `−${-value}`
  return String(value)
}

const signed = (n: number) => (n >= 0 ? `+${n}` : `−${-n}`)

// --- Aplicar -------------------------------------------------------------------------------

type D = Draft<CampaignSheet>

function findCharacter(s: D, id: string) {
  const c = s.crew.find((x) => x.id === id)
  if (!c) throw new SheetError(`No existe el tripulante ${id}`)
  return c
}

function findEntity<T extends { id: string }>(list: T[], id: string, what: string): T {
  const e = list.find((x) => x.id === id)
  if (!e) throw new SheetError(`No existe ${what} ${id}`)
  return e
}

/** Dónde está un objeto: Stash o equipo de un tripulante. */
export function locateItem(
  s: Pick<CampaignSheet, 'stash' | 'crew'>,
  itemId: string,
): { list: Item[]; index: number; ownerId?: string } | undefined {
  const i = s.stash.findIndex((x) => x.id === itemId)
  if (i >= 0) return { list: s.stash, index: i }
  for (const c of s.crew) {
    const j = c.equipment.findIndex((x) => x.id === itemId)
    if (j >= 0) return { list: c.equipment, index: j, ownerId: c.id }
  }
  return undefined
}

const nonNegative = (n: number) => Math.max(0, n)

/** El estado sigue a los turnos de Sick Bay: con 0 se vuelve a estar en activo (p.76). */
function syncSickBay(c: Draft<Character>): void {
  if (c.sickBayTurns > 0 && c.status === 'active') c.status = 'sick-bay'
  if (c.sickBayTurns === 0 && c.status === 'sick-bay') c.status = 'active'
}

/** Object.assign que borra las propiedades que llegan como undefined (campos opcionales). */
function assign<T extends object>(target: T, patch: Partial<T>): void {
  for (const [k, v] of Object.entries(patch) as [keyof T, T[keyof T] | undefined][]) {
    if (v === undefined) delete target[k]
    else target[k] = v
  }
}

function applyOne(s: D, o: SheetOp): void {
  switch (o.op) {
    case 'setCounter':
      s[o.counter] = nonNegative(o.value)
      return
    case 'adjustCounter':
      s[o.counter] = nonNegative(s[o.counter] + o.amount)
      return
    case 'setShip':
      if (o.ship) s.ship = { ...o.ship }
      else delete s.ship
      return
    case 'updateShip':
      if (!s.ship) throw new SheetError('No hay nave')
      assign(s.ship, o.patch)
      return
    case 'adjustShip':
      if (!s.ship) throw new SheetError('No hay nave')
      s.ship[o.field] = nonNegative(s.ship[o.field] + o.amount)
      return
    case 'addCharacter':
      if (s.crew.some((c) => c.id === o.character.id)) throw new SheetError('Tripulante repetido')
      s.crew.push(o.character)
      return
    case 'updateCharacter': {
      const c = findCharacter(s, o.id)
      const { stats, ...rest } = o.patch
      assign(c, rest)
      if (stats) Object.assign(c.stats, stats)
      // Un estado elegido a mano en la misma edición manda sobre los turnos.
      if (rest.sickBayTurns !== undefined && rest.status === undefined) syncSickBay(c)
      return
    }
    case 'adjustCharacter': {
      const c = findCharacter(s, o.id)
      if ((STAT_IDS as string[]).includes(o.field)) {
        const stat = o.field as StatId
        // Combat Skill y Savvy pueden ser negativos en teoría; el resto no baja de 0.
        const v = c.stats[stat] + o.amount
        c.stats[stat] = stat === 'combat' || stat === 'savvy' ? v : nonNegative(v)
      } else {
        const f = o.field as 'xp' | 'sickBayTurns' | 'upgradesBought'
        c[f] = nonNegative(c[f] + o.amount)
        if (f === 'sickBayTurns') syncSickBay(c)
      }
      return
    }
    case 'removeCharacter': {
      const i = s.crew.findIndex((c) => c.id === o.id)
      if (i < 0) throw new SheetError(`No existe el tripulante ${o.id}`)
      s.crew.splice(i, 1)
      return
    }
    case 'addItem':
      if (o.to) findCharacter(s, o.to).equipment.push(o.item)
      else s.stash.push(o.item)
      return
    case 'moveItem': {
      const at = locateItem(s, o.itemId)
      if (!at) throw new SheetError(`No existe el objeto ${o.itemId}`)
      if (at.ownerId === o.to) return
      const [item] = at.list.splice(at.index, 1)
      if (o.to) findCharacter(s, o.to).equipment.push(item!)
      else s.stash.push(item!)
      return
    }
    case 'updateItem': {
      const at = locateItem(s, o.itemId)
      if (!at) throw new SheetError(`No existe el objeto ${o.itemId}`)
      assign(at.list[at.index]!, o.patch)
      return
    }
    case 'removeItem': {
      const at = locateItem(s, o.itemId)
      if (!at) throw new SheetError(`No existe el objeto ${o.itemId}`)
      at.list.splice(at.index, 1)
      return
    }
    case 'addWorld':
      s.worlds.push(o.world)
      if (o.makeCurrent || !s.currentWorldId) s.currentWorldId = o.world.id
      return
    case 'updateWorld':
      assign(findEntity(s.worlds, o.id, 'el mundo'), o.patch)
      return
    case 'removeWorld': {
      const i = s.worlds.findIndex((w) => w.id === o.id)
      if (i < 0) throw new SheetError(`No existe el mundo ${o.id}`)
      s.worlds.splice(i, 1)
      if (s.currentWorldId === o.id) delete s.currentWorldId
      return
    }
    case 'setCurrentWorld':
      findEntity(s.worlds, o.id, 'el mundo')
      s.currentWorldId = o.id
      return
    case 'addRival':
      s.rivals.push(o.rival)
      return
    case 'updateRival':
      assign(findEntity(s.rivals, o.id, 'el Rival'), o.patch)
      return
    case 'removeRival': {
      const i = s.rivals.findIndex((r) => r.id === o.id)
      if (i < 0) throw new SheetError(`No existe el Rival ${o.id}`)
      s.rivals.splice(i, 1)
      return
    }
    case 'addPatron':
      s.patrons.push(o.patron)
      return
    case 'updatePatron': {
      assign(findEntity(s.patrons, o.id, 'el Patrón'), o.patch)
      return
    }
    case 'removePatron': {
      const i = s.patrons.findIndex((p) => p.id === o.id)
      if (i < 0) throw new SheetError(`No existe el Patrón ${o.id}`)
      s.patrons.splice(i, 1)
      return
    }
    case 'addJob':
      if (s.jobs.some((j) => j.id === o.job.id)) throw new SheetError('Oferta repetida')
      s.jobs.push(o.job)
      return
    case 'updateJob':
      assign(findEntity(s.jobs, o.id, 'la oferta'), o.patch)
      return
    case 'removeJob': {
      const i = s.jobs.findIndex((j) => j.id === o.id)
      if (i < 0) throw new SheetError(`No existe la oferta ${o.id}`)
      s.jobs.splice(i, 1)
      return
    }
    case 'setQuest':
      if (o.quest) s.quest = { ...o.quest }
      else delete s.quest
      return
    case 'setInvaded': {
      const i = s.invadedWorlds.findIndex((w) => w.worldId === o.worldId)
      if (o.warBonus === null) {
        if (i >= 0) s.invadedWorlds.splice(i, 1)
      } else if (i >= 0) s.invadedWorlds[i]!.warBonus = o.warBonus
      else s.invadedWorlds.push({ worldId: o.worldId, warBonus: o.warBonus })
      return
    }
    case 'setStar':
      s.starsOfTheStory[o.star] = o.used
      return
    case 'setFlavor':
      if (o.flavor) s.flavor = { ...o.flavor }
      else delete s.flavor
      return
    case 'adjustVictory':
      s.victoryProgress[o.counter] = nonNegative((s.victoryProgress[o.counter] ?? 0) + o.amount)
      return
    case 'updateSettings':
      assign(s.settings, o.patch)
      return
  }
}

export function applyOps(draft: D, ops: readonly SheetOp[]): void {
  for (const o of ops) applyOne(draft, o)
}

export interface OpsResult<T> {
  next: T
  patch: StatePatch
  /** Líneas legibles para el diario, una por operación que cambió algo. */
  lines: string[]
}

/** Aplica las operaciones a una campaña (o cualquier objeto que contenga la hoja). */
export function runOps<T extends CampaignSheet>(campaign: T, ops: readonly SheetOp[]): OpsResult<T> {
  const lines: string[] = []
  const { next, patch } = produceWithStatePatch(campaign, (d) => {
    for (const o of ops) {
      const before = JSON.stringify(d)
      const snapshot = JSON.parse(before) as CampaignSheet
      applyOne(d as unknown as D, o)
      if (JSON.stringify(d) !== before) lines.push(describeOp(snapshot, d as unknown as CampaignSheet, o))
    }
  })
  return { next, patch, lines }
}

// --- Describir -----------------------------------------------------------------------------

const charName = (s: Pick<CampaignSheet, 'crew'>, id: string | undefined) =>
  (id && s.crew.find((c) => c.id === id)?.name) || 'Stash'

function itemName(s: Pick<CampaignSheet, 'stash' | 'crew'>, id: string): string {
  const at = locateItem(s, id)
  return at ? at.list[at.index]!.name : 'objeto'
}

const worldName = (s: Pick<CampaignSheet, 'worlds'>, id: string) =>
  s.worlds.find((w) => w.id === id)?.name ?? 'mundo'

/** Nombre del mundo, o «sin mundo» para un contacto sin mundo anotado. */
const worldOrNone = (s: Pick<CampaignSheet, 'worlds'>, id: string) => (id ? worldName(s, id) : 'sin mundo')

function describeCharPatch(before: Character, after: Character): string {
  const parts: string[] = []
  for (const st of STAT_IDS) {
    if (before.stats[st] !== after.stats[st])
      parts.push(
        `${STAT_LABELS[st]} ${formatStat(st, before.stats[st])} → ${formatStat(st, after.stats[st])}`,
      )
  }
  const fields: [keyof Character, string][] = [
    ['name', 'nombre'],
    ['species', 'especie'],
    ['type', 'tipo'],
    ['background', 'Background'],
    ['motivation', 'Motivation'],
    ['class', 'Class'],
    ['xp', 'XP'],
    ['sickBayTurns', 'Sick Bay'],
    ['upgradesBought', 'mejoras'],
  ]
  if (before.status !== after.status)
    parts.push(`${STATUS_LABELS[before.status]} → ${STATUS_LABELS[after.status]}`)
  for (const [f, label] of fields) {
    if (before[f] !== after[f])
      parts.push(`${label} ${String(before[f] ?? '—')} → ${String(after[f] ?? '—')}`)
  }
  if (before.isLeader !== after.isLeader) parts.push(after.isLeader ? 'es el Líder' : 'deja de ser el Líder')
  if (before.training.join() !== after.training.join())
    parts.push(`Advanced Training: ${after.training.join(', ') || '—'}`)
  if ((before.notes ?? '') !== (after.notes ?? '')) parts.push('notas')
  if ((before.botUpgrades ?? []).join() !== (after.botUpgrades ?? []).join()) parts.push('mejoras de Bot')
  return `${after.name}: ${parts.join(', ') || 'sin cambios'}`
}

export function describeOp(before: CampaignSheet, after: CampaignSheet, o: SheetOp): string {
  switch (o.op) {
    case 'setCounter':
    case 'adjustCounter':
      return `${COUNTER_LABELS[o.counter]}: ${before[o.counter]} → ${after[o.counter]}`
    case 'setShip':
      return o.ship ? `Nave: ${o.ship.name || o.ship.type}` : 'Nave perdida'
    case 'updateShip': {
      const b = before.ship!
      const a = after.ship!
      const parts: string[] = []
      if (b.name !== a.name) parts.push(`nombre ${b.name || '—'} → ${a.name || '—'}`)
      if (b.type !== a.type) parts.push(`tipo ${a.type}`)
      for (const f of ['hullMax', 'hullDamage', 'debt'] as const)
        if (b[f] !== a[f]) parts.push(`${SHIP_LABELS[f]} ${b[f]} → ${a[f]}`)
      if (b.traits.join() !== a.traits.join()) parts.push(`rasgos: ${a.traits.join(', ') || '—'}`)
      if (b.components.join() !== a.components.join())
        parts.push(`componentes: ${a.components.join(', ') || '—'}`)
      return `Nave: ${parts.join(', ')}`
    }
    case 'adjustShip':
      return `Nave: ${SHIP_LABELS[o.field]} ${before.ship![o.field]} → ${after.ship![o.field]}`
    case 'addCharacter':
      return `Nuevo tripulante: ${o.character.name} (${o.character.species})`
    case 'updateCharacter':
      return describeCharPatch(
        before.crew.find((c) => c.id === o.id)!,
        after.crew.find((c) => c.id === o.id)!,
      )
    case 'adjustCharacter': {
      const b = before.crew.find((c) => c.id === o.id)!
      const a = after.crew.find((c) => c.id === o.id)!
      if ((STAT_IDS as string[]).includes(o.field)) {
        const st = o.field as StatId
        return `${a.name}: ${STAT_LABELS[st]} ${formatStat(st, b.stats[st])} → ${formatStat(st, a.stats[st])}`
      }
      const f = o.field as 'xp' | 'sickBayTurns' | 'upgradesBought'
      if (f === 'sickBayTurns')
        return a.sickBayTurns === 0
          ? `${a.name} sale de Sick Bay`
          : `${a.name} → Sick Bay ${a.sickBayTurns} turno${a.sickBayTurns === 1 ? '' : 's'}`
      return `${a.name}: ${CHAR_COUNTER_LABELS[f]} ${b[f]} → ${a[f]}`
    }
    case 'removeCharacter':
      return `Tripulante eliminado de la hoja: ${charName(before, o.id)}`
    case 'addItem':
      return `${o.item.name} → ${charName(after, o.to)}`
    case 'moveItem':
      return `${itemName(before, o.itemId)}: ${charName(before, locateItem(before, o.itemId)?.ownerId)} → ${charName(after, o.to)}`
    case 'updateItem': {
      const name = itemName(after, o.itemId)
      if (o.patch.damaged !== undefined && Object.keys(o.patch).length === 1)
        return `${name}: ${o.patch.damaged ? 'dañado' : 'reparado'}`
      const b = locateItem(before, o.itemId)!
      const was = b.list[b.index]!
      const a = locateItem(after, o.itemId)!
      const now = a.list[a.index]!
      const parts: string[] = []
      if (was.name !== now.name) parts.push(`nombre ${was.name} → ${now.name}`)
      if (was.kind !== now.kind) parts.push(`tipo ${was.kind} → ${now.kind}`)
      if (was.damaged !== now.damaged) parts.push(now.damaged ? 'dañado' : 'reparado')
      if (was.uses !== now.uses) parts.push(`usos ${was.uses ?? '—'} → ${now.uses ?? '—'}`)
      return `${was.name}: ${parts.join(', ') || 'sin cambios'}`
    }
    case 'removeItem':
      return `Objeto quitado: ${itemName(before, o.itemId)}`
    case 'addWorld':
      return `Nuevo mundo: ${o.world.name}${after.currentWorldId === o.world.id ? ' (mundo actual)' : ''}`
    case 'updateWorld': {
      const b = before.worlds.find((w) => w.id === o.id)!
      const a = after.worlds.find((w) => w.id === o.id)!
      const parts: string[] = []
      if (b.name !== a.name) parts.push(`nombre ${b.name} → ${a.name}`)
      if (b.traits.join() !== a.traits.join()) parts.push(`rasgos: ${a.traits.join(', ') || '—'}`)
      if (b.licence !== a.licence) parts.push(`licencia ${LICENCE_LABELS[a.licence]}`)
      if (b.invaded !== a.invaded) parts.push(a.invaded ? 'invadido' : 'ya no está invadido')
      if ((b.notes ?? '') !== (a.notes ?? '')) parts.push('notas')
      return `Mundo ${a.name}: ${parts.join(', ')}`
    }
    case 'removeWorld':
      return `Mundo quitado: ${worldName(before, o.id)}`
    case 'setCurrentWorld':
      return `Mundo actual: ${worldName(after, o.id)}`
    case 'addRival':
      return `Nuevo Rival: ${o.rival.name || o.rival.enemyType}`
    case 'updateRival': {
      const r = after.rivals.find((x) => x.id === o.id)!
      if (o.patch.tracked !== undefined && Object.keys(o.patch).length === 1)
        return `Rival ${r.name || r.enemyType}: ${r.tracked ? 'rastreado' : 'sin rastrear'}`
      if (o.patch.enemyType !== undefined && Object.keys(o.patch).length === 1) {
        const prev = before.rivals.find((x) => x.id === o.id)!
        return `Rival ${r.name ? `${r.name}: ` : ''}${prev.enemyType} → ${r.enemyType}`
      }
      const prev = before.rivals.find((x) => x.id === o.id)!
      const parts: string[] = []
      if (prev.name !== r.name) parts.push(`nombre ${prev.name || '—'} → ${r.name || '—'}`)
      if (prev.enemyType !== r.enemyType) parts.push(`tipo ${prev.enemyType} → ${r.enemyType}`)
      if (prev.worldId !== r.worldId)
        parts.push(`mundo ${worldOrNone(before, prev.worldId)} → ${worldOrNone(after, r.worldId)}`)
      if (prev.tracked !== r.tracked) parts.push(r.tracked ? 'rastreado' : 'sin rastrear')
      if ((prev.notes ?? '') !== (r.notes ?? '')) parts.push('notas')
      return `Rival ${prev.name || prev.enemyType}: ${parts.join(', ') || 'sin cambios'}`
    }
    case 'removeRival': {
      const r = before.rivals.find((x) => x.id === o.id)!
      return `Rival eliminado: ${r.name || r.enemyType}`
    }
    case 'addPatron':
      return `Nuevo Patrón: ${o.patron.name || o.patron.type}`
    case 'updatePatron': {
      const p = after.patrons.find((x) => x.id === o.id)!
      if (o.patch.benefit !== undefined && Object.keys(o.patch).length <= 2)
        return `Patrón ${p.name || p.type}: Benefit ${p.benefit}${p.persistent && o.patch.persistent ? ' (Persistent)' : ''}`
      if (o.patch.type !== undefined && Object.keys(o.patch).length === 1) {
        const prev = before.patrons.find((x) => x.id === o.id)!
        return `Patrón ${p.name ? `${p.name}: ` : ''}${prev.type} → ${p.type}`
      }
      const prev = before.patrons.find((x) => x.id === o.id)!
      const parts: string[] = []
      if ((prev.name ?? '') !== (p.name ?? '')) parts.push(`nombre ${prev.name || '—'} → ${p.name || '—'}`)
      if (prev.type !== p.type) parts.push(`tipo ${prev.type} → ${p.type}`)
      if (prev.worldId !== p.worldId)
        parts.push(`mundo ${worldOrNone(before, prev.worldId)} → ${worldOrNone(after, p.worldId)}`)
      if (prev.persistent !== p.persistent) parts.push(p.persistent ? 'Persistent' : 'deja de ser Persistent')
      if ((prev.benefit ?? '') !== (p.benefit ?? '')) parts.push(`Benefit ${p.benefit || '—'}`)
      return `Patrón ${prev.name || prev.type}: ${parts.join(', ') || 'sin cambios'}`
    }
    case 'removePatron': {
      const p = before.patrons.find((x) => x.id === o.id)!
      return `Patrón eliminado: ${p.name || p.type}`
    }
    case 'addJob':
      return o.job.patronId
        ? `Oferta de un contacto: ${jobLabel(o.job)}`
        : o.job.patronType === UNDETERMINED
          ? 'Oferta nueva'
          : `Oferta nueva: ${jobLabel(o.job)}`
    case 'updateJob':
      return describeJob(
        before.jobs.find((j) => j.id === o.id)!,
        after.jobs.find((j) => j.id === o.id)!,
      )
    case 'removeJob':
      return `Oferta quitada: ${jobLabel(before.jobs.find((j) => j.id === o.id)!)}`
    case 'setQuest':
      if (!o.quest) return 'Quest terminada'
      if (!before.quest?.active && o.quest.active) return 'Empieza una Quest'
      return `Quest: ${o.quest.questRumors} Quest Rumors${o.quest.finaleNext ? ', la próxima es la final' : ''}${o.quest.offWorld ? ', en otro mundo' : ''}`
    case 'setInvaded':
      return o.warBonus === null
        ? `Deja de seguirse la invasión de ${worldName(before, o.worldId)}`
        : `Invasión de ${worldName(after, o.worldId)}: bonus de guerra ${signed(o.warBonus)}`
    case 'setStar':
      return `Stars of the Story · ${STAR_LABELS[o.star]}: ${o.used ? 'usada' : 'disponible'}`
    case 'setFlavor':
      return o.flavor
        ? `Tripulación: ${o.flavor.metThrough} · ${o.flavor.characterizedAs}`
        : 'Sin descripción'
    case 'adjustVictory':
      return `Progreso: ${VICTORY_LABELS[o.counter]} ${before.victoryProgress[o.counter] ?? 0} → ${after.victoryProgress[o.counter] ?? 0}`
    case 'updateSettings':
      return 'Ajustes de la campaña actualizados'
  }
}

const jobLabel = (j: Pick<JobOffer, 'patronName' | 'patronType'>) => j.patronName || j.patronType

const STATUS_LINES: Record<JobOffer['status'], string> = {
  offered: 'Oferta reabierta',
  accepted: 'Trabajo aceptado',
  rejected: 'Oferta rechazada',
  done: 'Trabajo cumplido',
  failed: 'Trabajo fallido',
  expired: 'Oferta caducada',
}

/** «Oferta: Corporation», «Corporation: Danger Pay 3, paga con 2 dados», «Trabajo aceptado: Corporation»… */
function describeJob(b: JobOffer, a: JobOffer): string {
  const name = jobLabel(a)
  if (b.status !== a.status) return `${STATUS_LINES[a.status]}: ${name}`
  if (b.patronType !== a.patronType && b.patronType === UNDETERMINED) return `Oferta: ${a.patronType}`
  const parts: string[] = []
  if (b.patronType !== a.patronType) parts.push(`tipo ${b.patronType} → ${a.patronType}`)
  if ((b.patronName ?? '') !== (a.patronName ?? '')) parts.push(`nombre ${a.patronName || '—'}`)
  if (b.dangerPay !== a.dangerPay || !!b.payRollTwice !== !!a.payRollTwice)
    parts.push(`Danger Pay ${a.dangerPay}${a.payRollTwice ? ', paga con 2 dados' : ''}`)
  const newlyTimed = !b.rolled?.includes('timeFrame') && !!a.rolled?.includes('timeFrame')
  if (b.deadlineTurn !== a.deadlineTurn || newlyTimed)
    parts.push(a.deadlineTurn === undefined ? 'sin plazo' : `plazo hasta el turno ${a.deadlineTurn}`)
  for (const [k, label] of [
    ['benefits', 'Benefits'],
    ['hazards', 'Hazards'],
    ['conditions', 'Conditions'],
  ] as const) {
    if ((b[k] ?? '') !== (a[k] ?? '')) parts.push(`${label} → ${a[k] || '—'}`)
    else if (!a[k] && !b.rolled?.includes(k) && a.rolled?.includes(k)) parts.push(`sin ${label}`)
  }
  if (b.worldId !== a.worldId) parts.push('cambia de mundo')
  if (b.patronId !== a.patronId && a.patronId) parts.push('pasa a contactos')
  return `${name}: ${parts.join(', ') || 'oferta editada'}`
}

export const LICENCE_LABELS: Record<World['licence'], string> = {
  none: 'no requerida',
  required: 'requerida',
  owned: 'conseguida',
}
