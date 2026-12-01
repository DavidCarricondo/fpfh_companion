/**
 * Modelo de la hoja de campaña (v2, spec §5.4). Vive en el motor porque las operaciones,
 * efectos y checks (puros) trabajan sobre él; el store lo persiste tal cual.
 */

export type Difficulty = 'easy' | 'normal' | 'challenging' | 'hardcore' | 'insanity'
export type CrewSize = 4 | 5 | 6

export interface CampaignSettings {
  crewSize: CrewSize
  difficulty: Difficulty
  storyTrack: boolean
  victory?: string
  houseRules?: string
  battleEvents: boolean
  /**
   * v2: la app deduce los flags de los pasos del estado y ofrece automatismos (spec §9, §14).
   * Las campañas migradas de v1 empiezan con la hoja vacía y esto desactivado.
   */
  automation: boolean
}

export type StatId = 'reactions' | 'speed' | 'combat' | 'toughness' | 'savvy' | 'luck'
export type Stats = Record<StatId, number>

export const STAT_IDS: readonly StatId[] = ['reactions', 'speed', 'combat', 'toughness', 'savvy', 'luck']

export type CharacterType = 'human' | 'primary-alien' | 'bot' | 'strange'
export type CharacterStatus = 'active' | 'sick-bay' | 'suspended' | 'dead' | 'left'

export type ItemKind = 'weapon' | 'gear' | 'gadget' | 'consumable' | 'implant' | 'ship-part'

export interface Item {
  id: string
  name: string
  kind: ItemKind
  damaged: boolean
  uses?: number
}

export interface Character {
  id: string
  name: string
  isLeader: boolean
  type: CharacterType
  /** 'Baseline Human', "K'Erin", 'Assault Bot'… (nombre de la fila de la tabla) */
  species: string
  background?: string
  motivation?: string
  class?: string
  stats: Stats
  xp: number
  upgradesBought: number
  /** Atributos ya mejorados con créditos (Bots: una vez por atributo, p.123). */
  botUpgrades?: StatId[]
  equipment: Item[]
  sickBayTurns: number
  /** Advanced Training */
  training: string[]
  status: CharacterStatus
  notes?: string
}

export interface Ship {
  name: string
  type: string
  hullMax: number
  hullDamage: number
  debt: number
  traits: string[]
  components: string[]
}

export type Licence = 'none' | 'required' | 'owned'

export interface World {
  id: string
  name: string
  traits: string[]
  licence: Licence
  invaded: boolean
  notes?: string
}

export interface Rival {
  id: string
  name: string
  enemyType: string
  worldId: string
  tracked: boolean
  notes?: string
}

export interface Job {
  dangerPay: number
  timeTurns: number
  benefits?: string
  hazards?: string
  conditions?: string
  deadlineTurn: number
}

export interface Patron {
  id: string
  type: string
  worldId: string
  persistent: boolean
  name?: string
  job?: Job
}

export interface Quest {
  active: boolean
  questRumors: number
  finaleNext: boolean
  offWorld: boolean
}

export type StarOfTheStory = 'timeToGo' | 'lookedWorse' | 'mate' | 'luckyShot' | 'rainyDay'
export const STARS: readonly StarOfTheStory[] = ['timeToGo', 'lookedWorse', 'mate', 'luckyShot', 'rainyDay']

/** Contadores del progreso hacia la condición de victoria (los turnos y mejoras se deducen). */
export type VictoryCounter = 'battlesWon' | 'questsCompleted' | 'uniqueKills'

/** La parte de la campaña que describe el estado del juego (la "hoja"). */
export interface CampaignSheet {
  turn: number
  settings: CampaignSettings
  credits: number
  storyPoints: number
  crew: Character[]
  ship?: Ship
  stash: Item[]
  /** Mundo actual; falta hasta que se anota el primero. */
  currentWorldId?: string
  worlds: World[]
  rivals: Rival[]
  patrons: Patron[]
  /** Quest Rumors (fuera de una Quest). */
  rumors: number
  quest?: Quest
  invadedWorlds: { worldId: string; warBonus: number }[]
  starsOfTheStory: Record<StarOfTheStory, boolean>
  flavor?: { metThrough: string; characterizedAs: string }
  victoryProgress: Partial<Record<VictoryCounter, number>>
}

export const emptyStats = (): Stats => ({
  reactions: 0,
  speed: 0,
  combat: 0,
  toughness: 0,
  savvy: 0,
  luck: 0,
})

/** Campos de la hoja con sus valores iniciales (campaña nueva o migrada de v1). */
export function emptySheet(): Omit<CampaignSheet, 'turn' | 'settings'> {
  return {
    credits: 0,
    storyPoints: 0,
    crew: [],
    stash: [],
    worlds: [],
    rivals: [],
    patrons: [],
    rumors: 0,
    invadedWorlds: [],
    starsOfTheStory: { timeToGo: false, lookedWorse: false, mate: false, luckyShot: false, rainyDay: false },
    victoryProgress: {},
  }
}

/** Tripulantes que siguen en la campaña (no muertos ni marchados). */
export function rosterOf(sheet: Pick<CampaignSheet, 'crew'>): Character[] {
  return sheet.crew.filter((c) => c.status !== 'dead' && c.status !== 'left')
}

export const isBot = (c: Pick<Character, 'type' | 'species'>): boolean =>
  c.type === 'bot' || /\bbot\b/i.test(c.species)

/** Tipo provisional de los Rivales y Patrones que se crean sin tirar aún su tipo. */
export const UNDETERMINED = 'Por determinar'

/** Rivales del mundo actual (o sin mundo asignado). */
export function localRivals(sheet: Pick<CampaignSheet, 'rivals' | 'currentWorldId'>): Rival[] {
  return sheet.rivals.filter((r) => !r.worldId || !sheet.currentWorldId || r.worldId === sheet.currentWorldId)
}

/** Patrones del mundo actual (o sin mundo asignado) y los Persistent, que os acompañan. */
export function localPatrons(sheet: Pick<CampaignSheet, 'patrons' | 'currentWorldId'>): Patron[] {
  return sheet.patrons.filter(
    (p) => !p.worldId || !sheet.currentWorldId || p.worldId === sheet.currentWorldId || p.persistent,
  )
}

export function currentWorld(sheet: Pick<CampaignSheet, 'worlds' | 'currentWorldId'>): World | undefined {
  return sheet.worlds.find((w) => w.id === sheet.currentWorldId)
}

/** Todos los objetos: Stash y equipo de la tripulación en activo. */
export function allItems(sheet: Pick<CampaignSheet, 'crew' | 'stash'>): { item: Item; ownerId?: string }[] {
  return [
    ...sheet.stash.map((item) => ({ item })),
    ...rosterOf(sheet).flatMap((c) => c.equipment.map((item) => ({ item, ownerId: c.id }))),
  ]
}
