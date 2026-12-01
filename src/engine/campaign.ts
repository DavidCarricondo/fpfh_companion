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

export type JobStatus = 'offered' | 'accepted' | 'rejected' | 'done' | 'failed' | 'expired'

/** Partes de una oferta que se generan con las tablas de Patrón (pp.83-84). */
export type JobPart = 'patron' | 'dangerPay' | 'timeFrame' | 'benefits' | 'hazards' | 'conditions'
export const JOB_PARTS: readonly JobPart[] = [
  'patron',
  'dangerPay',
  'timeFrame',
  'benefits',
  'hazards',
  'conditions',
]

/** Oferta de trabajo de un Patrón (docs/PATRON-JOBS.md §4). Una oferta no hace al Patrón contacto. */
export interface JobOffer {
  id: string
  /** Contacto que la ofrece; sin él, es un Patrón nuevo (aún no es contacto). */
  patronId?: string
  /** Tipo del Patrón (de la tabla Patron, o el del contacto). */
  patronType: string
  patronName?: string
  /** Mundo donde se ofreció. */
  worldId: string
  offeredTurn: number
  /** Último turno para completarlo; sin valor = «Any time.». */
  deadlineTurn?: number
  dangerPay: number
  /** «+3 credits and roll twice»: Get Paid tira 2 dados y se queda el mejor. */
  payRollTwice?: boolean
  benefits?: string
  hazards?: string
  conditions?: string
  status: JobStatus
  /** Se jugó su batalla (para el Danger Pay al fallar). */
  attempted?: boolean
  /** Partes ya generadas con las tablas (para saber qué falta y si «Any time.» está tirado). */
  rolled?: JobPart[]
  /** Turno en que se cerró como cumplido o fallido (el trabajo de la batalla de ese turno). */
  resolvedTurn?: number
}

export interface Patron {
  id: string
  type: string
  worldId: string
  persistent: boolean
  name?: string
  /** Benefit del primer trabajo; se repite en los siguientes (p.83). */
  benefit?: string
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
  /** Contactos (Patrones con los que ya has cumplido un trabajo). */
  patrons: Patron[]
  /** Ofertas de trabajo, abiertas y cerradas (las cerradas quedan como historial). */
  jobs: JobOffer[]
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
    jobs: [],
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

/** Contactos del mundo actual (o sin mundo asignado) y los Persistent, que os acompañan. */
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

// --- Ofertas de trabajo (docs/PATRON-JOBS.md) ---------------------------------------------------

export const isOpenJob = (j: Pick<JobOffer, 'status'>) => j.status === 'offered' || j.status === 'accepted'

/** Nombre con que se cita una oferta: el del Patrón o su tipo. */
export const jobName = (j: Pick<JobOffer, 'patronName' | 'patronType'>) => j.patronName || j.patronType

export const jobHas = (j: Pick<JobOffer, 'benefits' | 'hazards' | 'conditions'>, name: string): boolean =>
  [j.benefits, j.hazards, j.conditions].some((v) => v?.trim().toLowerCase() === name.toLowerCase())

/** Ofertas abiertas del mundo actual. */
export function localJobs(sheet: Pick<CampaignSheet, 'jobs' | 'currentWorldId'>): JobOffer[] {
  return sheet.jobs.filter(
    (j) => isOpenJob(j) && (!j.worldId || !sheet.currentWorldId || j.worldId === sheet.currentWorldId),
  )
}

/** El trabajo aceptado en curso, si lo hay (solo uno a la vez). */
export function acceptedJob(sheet: Pick<CampaignSheet, 'jobs'>): JobOffer | undefined {
  return sheet.jobs.find((j) => j.status === 'accepted')
}

/** Trabajo de la batalla de este turno: el aceptado o el que se cerró este turno. */
export function battleJob(sheet: Pick<CampaignSheet, 'jobs'>, turn: number): JobOffer | undefined {
  return (
    acceptedJob(sheet) ??
    sheet.jobs.find((j) => (j.status === 'done' || j.status === 'failed') && j.resolvedTurn === turn)
  )
}

/** La oferta sigue al viajar: su Patrón es un contacto Persistent o tiene el Benefit Persistent. */
export function jobIsPersistent(sheet: Pick<CampaignSheet, 'patrons'>, j: JobOffer): boolean {
  if (jobHas(j, 'Persistent')) return true
  return !!j.patronId && !!sheet.patrons.find((p) => p.id === j.patronId)?.persistent
}

export const jobRolled = (j: Pick<JobOffer, 'rolled'>, part: JobPart) => !!j.rolled?.includes(part)
export const jobComplete = (j: Pick<JobOffer, 'rolled' | 'patronType'>) =>
  j.patronType !== UNDETERMINED && JOB_PARTS.every((p) => jobRolled(j, p))
