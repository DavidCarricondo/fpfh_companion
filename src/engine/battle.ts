/**
 * Asistente de batalla (v3, spec §5.5 y §10): modelo y transiciones puras de una batalla.
 *
 * La batalla lleva la contabilidad (quién actúa, aturdimientos, bajas, moral); los disparos y
 * los combates se resuelven en la mesa. Cada cambio es una `BattleAction` que `applyBattleAction`
 * convierte en el estado siguiente más la línea del diario. Puro: ids y fecha llegan hechos.
 *
 * Reglas citadas: ronda p.112-114, aturdimiento p.40, moral p.114, fin de batalla p.114-115.
 */
import type { StarOfTheStory } from './campaign'
import type { SheetOp } from './sheet'

export type MissionKind = 'opportunity' | 'patron' | 'rival' | 'quest' | 'invasion'
export const MISSION_KINDS: readonly MissionKind[] = ['opportunity', 'patron', 'rival', 'quest', 'invasion']

/** Códigos de IA del libro (p.93). */
export type AiCode = 'A' | 'C' | 'D' | 'G' | 'R' | 'T' | 'B'
export const AI_CODES: readonly AiCode[] = ['A', 'C', 'D', 'G', 'R', 'T', 'B']
export const AI_NAMES: Readonly<Record<AiCode, string>> = {
  A: 'Aggressive',
  C: 'Cautious',
  D: 'Defensive',
  G: 'Guardian',
  R: 'Rampage',
  T: 'Tactical',
  B: 'Beast',
}
export const isAiCode = (v: unknown): v is AiCode => typeof v === 'string' && AI_CODES.includes(v as AiCode)

/** Fases de la ronda (p.112): Reacción → Rápidas → Enemigo → Lentas → Fase final. */
/**
 * 'initiative' solo existe antes de la ronda 1, si se tomó la iniciativa (p.112); no forma parte
 * del ciclo de cada ronda.
 */
export type BattlePhase = 'initiative' | 'reaction' | 'quick' | 'enemy' | 'slow' | 'end'
export const PHASES: readonly BattlePhase[] = ['reaction', 'quick', 'enemy', 'slow', 'end']

export type Side = 'crew' | 'enemy'
export type Role = 'specialist' | 'lieutenant' | 'unique'
/**
 * `knocked-out`: tres aturdimientos a la vez (p.40); sale de la mesa pero no tira herida (p.122).
 * `left-table`: un tripulante que abandona el campo (p.114).
 */
export type CombatantStatus = 'active' | 'casualty' | 'knocked-out' | 'bailed' | 'left-table'

export interface Profile {
  reactions?: number
  speed: number
  combat: number
  toughness: number
  /** Armas (nombres del libro). */
  weapons: string[]
  /** Tirada de salvación: 6 = "6+". */
  save?: number
  luck?: number
  ai?: AiCode
}

export interface Combatant {
  id: string
  side: Side
  name: string
  role?: Role
  /** Tripulante de la hoja (crew) o nombre de la fila de tabla (enemigo). */
  refId?: string
  profile: Profile
  /** Reglas especiales en el texto del libro. */
  rules?: string
  /** No le afectan los dados de moral (Lugartenientes, Unique Individuals, Fearless, p.114). */
  fearless?: boolean
  /** Enemy Boss: al caer obliga a tirar un dado de moral más; vivo, reduce el Panic (p.105). */
  boss?: boolean
  /** Regla del Feral con un único 1 en la Reacción (p.112). */
  feral?: boolean
  stuns: number
  status: CombatantStatus
  /** Ronda en que dejó de estar activo. */
  outRound?: number
  /** Tripulante que causó la baja (enemigos). */
  killedBy?: string
  /** Tripulación: dado de Reacción asignado esta ronda y fase en que actúa. */
  reactionDie?: number
  acts?: 'quick' | 'slow'
  activated: boolean
  /** Fuera de la mesa por ahora (Delayed, p.88). */
  waiting?: boolean
}

/** Tipo de enemigo (fila de una subtabla de Enemy Encounter, p.94-103). */
export interface EnemyType {
  tableId: string
  name: string
  ai: AiCode
  /** [0, 0] = Panic 0: luchan hasta el final (p.114). */
  panic: [number, number]
  numbers: number
  speed: number
  combat: number
  toughness: number
  /** Código de armas ("2 B") o arma fija ("Claws (Damage +1)"). */
  weapons: string
  rules?: string
  /** Modificador a Seize the Initiative que impone el enemigo (Careless, Alert…). */
  seizeMod: number
  fearless: boolean
  stubborn: boolean
  invasionThreat: boolean
  save?: number
}

export type EndReason =
  'enemy-cleared' | 'enemy-withdrew' | 'crew-out' | 'crew-left' | 'time-to-go' | 'brief-engagement' | 'manual'

export interface BattleResult {
  won: boolean
  heldTheField: boolean
}

/** Lo elegido para generar la fuerza enemiga (se guarda para no perderlo al salir). */
export interface ForcePlan {
  count?: number
  weapon?: string
  specialistWeapon?: string
  /** Filas de Unique Individuals que acompañan al enemigo. */
  uniques: string[]
}

export interface Battle {
  id: string
  campaignId: string
  turn: number
  createdAt: string
  kind: MissionKind
  stage: 'setup' | 'rounds' | 'done'
  deployment?: string
  notableSight?: string
  objective?: string
  rivalAttack?: string
  /** Rival contra el que se lucha (misión de Rival), para su ficha en Contactos. */
  rivalId?: string
  /** Misión final de una Quest: siempre Fight Off, +1 enemigo (p.88). */
  questFinale: boolean
  enemy?: EnemyType
  forcePlan: ForcePlan
  /** Ajuste manual del rango de Panic (Veteran Opposition −1…). */
  panicMod: number
  enemies: Combatant[]
  crew: Combatant[]
  /** Borde de la mesa por el que entra la tripulación (1-4), sorteado (p.111). */
  edge?: number
  initiative?: { seized: boolean; acted: string[] }
  round: number
  phase: BattlePhase
  /** Enemigos retirados por combate en esta ronda (dados de moral, p.114). */
  casualtiesThisRound: number
  /** Dados de moral extra de esta ronda (Enemy Boss abatido). */
  extraMoraleDice: number
  /** Stubborn: ya se ignoró la primera baja de la batalla. */
  stubbornUsed: boolean
  firstBloodBy?: string
  /** Battle Events tirados (al final de las rondas 2 y 4). */
  events: string[]
  objectiveDone: boolean
  sightTaken: boolean
  starsUsed: StarOfTheStory[]
  ended?: EndReason
  result?: BattleResult
}

export function newBattle(input: {
  id: string
  campaignId: string
  turn: number
  createdAt: string
  kind: MissionKind
}): Battle {
  return {
    ...input,
    stage: 'setup',
    questFinale: false,
    forcePlan: { uniques: [] },
    panicMod: 0,
    enemies: [],
    crew: [],
    round: 0,
    phase: 'reaction',
    casualtiesThisRound: 0,
    extraMoraleDice: 0,
    stubbornUsed: false,
    events: [],
    objectiveDone: false,
    sightTaken: false,
    starsUsed: [],
  }
}

export const isOut = (c: Pick<Combatant, 'status'>) => c.status !== 'active'
export const activeOf = (list: readonly Combatant[]) => list.filter((c) => c.status === 'active')
/** Tripulantes sobre la mesa (no los que aún esperan por Delayed). */
export const onTable = (list: readonly Combatant[]) => activeOf(list).filter((c) => !c.waiting)
export const allCombatants = (b: Pick<Battle, 'crew' | 'enemies'>) => [...b.crew, ...b.enemies]
export const findCombatant = (b: Pick<Battle, 'crew' | 'enemies'>, id: string) =>
  allCombatants(b).find((c) => c.id === id)

// --- Reacción (p.112) ---------------------------------------------------------------------------

/** Dado ≤ Reactions → Acciones rápidas; mayor → lentas. */
export function actsFor(die: number, reactions: number): 'quick' | 'slow' {
  return die <= reactions ? 'quick' : 'slow'
}

/**
 * Regla del Feral (p.112): si los dados muestran exactamente un único 1, ese dado debe ir a un
 * Feral si es posible. Devuelve el aviso si la asignación la incumple.
 */
export function feralWarning(crew: readonly Combatant[]): string | undefined {
  const present = onTable(crew)
  const ferals = present.filter((c) => c.feral)
  if (ferals.length === 0) return undefined
  const ones = present.filter((c) => c.reactionDie === 1)
  if (ones.length !== 1) return undefined
  // Un único 1 asignado; si hay más dados sin asignar no se sabe aún si hubo un solo 1.
  if (present.some((c) => c.reactionDie === undefined)) return undefined
  if (ones[0]!.feral) return undefined
  return `Con un único 1 en los dados, ese dado debe ir a un Feral (${ferals.map((c) => c.name).join(', ')}).`
}

/** Tripulantes que aún no tienen dado ni fase esta ronda. */
export function unassigned(crew: readonly Combatant[]): Combatant[] {
  return onTable(crew).filter((c) => !c.acts)
}

// --- Fases ----------------------------------------------------------------------------------------

/** Figuras que actúan en una fase (p.112-113). */
export function actorsOf(b: Battle, phase: BattlePhase): Combatant[] {
  switch (phase) {
    case 'initiative':
      return onTable(b.crew)
    case 'quick':
      return onTable(b.crew).filter((c) => c.acts === 'quick')
    case 'slow':
      return onTable(b.crew).filter((c) => c.acts === 'slow')
    case 'enemy':
      return activeOf(b.enemies)
    default:
      return []
  }
}

/** Figuras de la fase que aún no han activado. */
export function pendingIn(b: Battle, phase: BattlePhase): Combatant[] {
  return actorsOf(b, phase).filter((c) => !c.activated)
}

export function nextPhase(phase: BattlePhase): BattlePhase {
  if (phase === 'initiative') return 'reaction'
  return PHASES[(PHASES.indexOf(phase) + 1) % PHASES.length]!
}

// --- Acciones -----------------------------------------------------------------------------------

export type ScenarioPatch = Partial<
  Pick<
    Battle,
    | 'kind'
    | 'deployment'
    | 'notableSight'
    | 'objective'
    | 'rivalAttack'
    | 'rivalId'
    | 'questFinale'
    | 'panicMod'
    | 'edge'
    | 'forcePlan'
  >
>

export type CombatantPatch = Partial<Pick<Combatant, 'name' | 'role' | 'profile' | 'fearless' | 'rules'>>

export type BattleAction =
  | { type: 'scenario'; patch: ScenarioPatch; text?: string }
  | { type: 'enemyType'; enemy: EnemyType | null }
  | { type: 'setEnemies'; enemies: Combatant[] }
  | { type: 'addEnemies'; enemies: Combatant[]; reason: string }
  | { type: 'updateCombatant'; id: string; patch: CombatantPatch }
  | { type: 'removeCombatant'; id: string }
  | { type: 'setCrew'; crew: Combatant[] }
  | { type: 'initiative'; seized: boolean }
  | { type: 'initiativeActed'; id: string; acted: boolean }
  | { type: 'startRounds' }
  | { type: 'reaction'; id: string; die: number | null }
  | { type: 'setActs'; id: string; acts: 'quick' | 'slow' }
  | { type: 'nextPhase' }
  | { type: 'activate'; id: string }
  | { type: 'stun'; id: string; amount: 1 | -1 }
  | { type: 'casualty'; id: string; by?: string }
  | { type: 'leaveTable'; id: string }
  | { type: 'arrive'; id: string }
  | { type: 'restore'; id: string }
  | { type: 'morale'; dice: number[]; bail: string[] }
  | { type: 'event'; text: string }
  | { type: 'objective'; done: boolean }
  | { type: 'sight'; taken: boolean }
  | { type: 'star'; star: StarOfTheStory }
  | { type: 'end'; reason: EndReason }
  | { type: 'reopen' }
  | { type: 'note'; text: string }

export interface ActionOutcome {
  next: Battle
  /** Línea del diario. */
  text: string
  /** Entrada menor: se ve en la batalla desplegada, no en la crónica exportada. */
  minor?: boolean
  /** Cambios en la hoja de campaña (Stars of the Story). */
  ops?: SheetOp[]
}

export class BattleError extends Error {
  override name = 'BattleError'
}

export const STAR_NAMES: Readonly<Record<StarOfTheStory, string>> = {
  timeToGo: "It's time to go!",
  lookedWorse: 'Looked worse than it was!',
  mate: 'Did you ever meet my mate?',
  luckyShot: 'Lucky shot!',
  rainyDay: 'Rainy day fund!',
}

export const END_LABELS: Readonly<Record<EndReason, string>> = {
  'enemy-cleared': 'Todos los enemigos fuera de combate o huidos',
  'enemy-withdrew': 'El enemigo se retira',
  'crew-out': 'Toda la tripulación fuera de combate',
  'crew-left': 'La tripulación abandona el campo',
  'time-to-go': "It's time to go! (Stars of the Story)",
  'brief-engagement': 'Brief engagement: la batalla termina sin resolverse',
  manual: 'Batalla terminada',
}

const PHASE_NAMES: Readonly<Record<BattlePhase, string>> = {
  initiative: 'Iniciativa',
  reaction: 'Reacción',
  quick: 'Acciones rápidas',
  enemy: 'Acciones del enemigo',
  slow: 'Acciones lentas',
  end: 'Fase final',
}
export const phaseName = (p: BattlePhase) => PHASE_NAMES[p]

const clone = (b: Battle): Battle => structuredClone(b)

function mustFind(b: Battle, id: string): Combatant {
  const c = findCombatant(b, id)
  if (!c) throw new BattleError(`No existe la figura ${id}`)
  return c
}

function takeOut(b: Battle, c: Combatant, status: CombatantStatus, removedByCombat: boolean) {
  c.status = status
  c.outRound = b.round
  c.stuns = 0
  if (c.side === 'enemy' && removedByCombat) {
    b.casualtiesThisRound += 1
    if (c.boss) b.extraMoraleDice += 1
  }
}

/** Aplica una acción. Lanza `BattleError` si no tiene sentido en el estado actual. */
export function applyBattleAction(battle: Battle, action: BattleAction): ActionOutcome {
  const b = clone(battle)
  const name = (id: string) => findCombatant(b, id)?.name ?? '?'
  switch (action.type) {
    case 'scenario': {
      Object.assign(b, action.patch)
      for (const [k, v] of Object.entries(action.patch)) if (v === undefined) delete (b as never)[k]
      return { next: b, text: action.text ?? 'Escenario actualizado', minor: !action.text }
    }
    case 'enemyType': {
      if (action.enemy) b.enemy = action.enemy
      else delete b.enemy
      return { next: b, text: action.enemy ? `Enemigo: ${action.enemy.name}` : 'Enemigo sin elegir' }
    }
    case 'setEnemies': {
      b.enemies = action.enemies
      return { next: b, text: `Fuerza enemiga: ${describeForce(action.enemies)}` }
    }
    case 'addEnemies': {
      b.enemies.push(...action.enemies)
      return {
        next: b,
        text: `${action.reason}: +${action.enemies.length} (${action.enemies.map((e) => e.name).join(', ')})`,
      }
    }
    case 'updateCombatant': {
      const c = mustFind(b, action.id)
      Object.assign(c, action.patch)
      return { next: b, text: `Ficha de ${c.name} actualizada`, minor: true }
    }
    case 'removeCombatant': {
      const c = mustFind(b, action.id)
      b.enemies = b.enemies.filter((x) => x.id !== c.id)
      b.crew = b.crew.filter((x) => x.id !== c.id)
      return { next: b, text: `${c.name} retirado de la batalla`, minor: true }
    }
    case 'setCrew': {
      b.crew = action.crew
      return {
        next: b,
        text: `Tripulación en la batalla: ${action.crew.map((c) => c.name).join(', ') || '—'}`,
      }
    }
    case 'initiative': {
      b.initiative = { seized: action.seized, acted: [] }
      return {
        next: b,
        text: action.seized ? 'Tomáis la iniciativa' : 'No tomáis la iniciativa',
        minor: true,
      }
    }
    case 'initiativeActed': {
      if (!b.initiative?.seized) throw new BattleError('No se tomó la iniciativa')
      const acted = new Set(b.initiative.acted)
      if (action.acted) acted.add(action.id)
      else acted.delete(action.id)
      b.initiative.acted = [...acted]
      return {
        next: b,
        text: `Iniciativa: ${name(action.id)} ${action.acted ? 'mueve o dispara' : 'no actúa'}`,
        minor: true,
      }
    }
    case 'startRounds': {
      if (b.crew.length === 0) throw new BattleError('Elige primero la tripulación')
      if (b.enemies.length === 0) throw new BattleError('Genera primero la fuerza enemiga')
      b.stage = 'rounds'
      startRound(b, 1)
      if (b.initiative?.seized) {
        // Antes de la ronda 1, cada tripulante puede mover o disparar (p.112).
        b.phase = 'initiative'
        return { next: b, text: 'Empieza la batalla · Iniciativa' }
      }
      return { next: b, text: 'Empieza la batalla · Ronda 1' }
    }
    case 'reaction': {
      const c = mustFind(b, action.id)
      if (c.side !== 'crew') throw new BattleError('Solo la tripulación tira Reacción')
      if (action.die === null) {
        delete c.reactionDie
        delete c.acts
        return { next: b, text: `Reacción: ${c.name} sin dado`, minor: true }
      }
      if (!Number.isInteger(action.die) || action.die < 1 || action.die > 6)
        throw new BattleError('Un dado de Reacción va de 1 a 6')
      c.reactionDie = action.die
      c.acts = actsFor(action.die, c.profile.reactions ?? 1)
      return {
        next: b,
        text: `Reacción: ${c.name} ← ${action.die} (Reactions ${c.profile.reactions ?? 1}) → ${c.acts === 'quick' ? 'rápida' : 'lenta'}`,
        minor: true,
      }
    }
    case 'setActs': {
      const c = mustFind(b, action.id)
      c.acts = action.acts
      return {
        next: b,
        text: `${c.name} actúa en ${action.acts === 'quick' ? 'Acciones rápidas' : 'Acciones lentas'}`,
        minor: true,
      }
    }
    case 'nextPhase': {
      if (b.stage !== 'rounds') throw new BattleError('La batalla no está en curso')
      if (b.phase === 'end') {
        startRound(b, b.round + 1)
        return { next: b, text: `Ronda ${b.round}` }
      }
      if (b.phase === 'reaction') {
        // Quien quede sin dado actúa en la fase lenta (p.112: todos actúan).
        for (const c of unassigned(b.crew)) c.acts = 'slow'
      }
      const from = b.phase
      b.phase = nextPhase(b.phase)
      if (from === 'initiative') return { next: b, text: 'Ronda 1 · Reacción' }
      return { next: b, text: `Ronda ${b.round} · ${phaseName(b.phase)}`, minor: true }
    }
    case 'activate': {
      const c = mustFind(b, action.id)
      if (c.status !== 'active') throw new BattleError(`${c.name} ya no está en la mesa`)
      if (c.activated) throw new BattleError(`${c.name} ya ha actuado esta ronda`)
      c.activated = true
      // p.40: tras actuar, una figura aturdida retira un marcador.
      const stunned = c.stuns > 0
      if (stunned) c.stuns -= 1
      return {
        next: b,
        text: `${c.name} actúa${stunned ? ` (aturdido: mueve O actúa; queda con ${c.stuns})` : ''}`,
        minor: true,
      }
    }
    case 'stun': {
      const c = mustFind(b, action.id)
      if (c.status !== 'active') throw new BattleError(`${c.name} ya no está en la mesa`)
      if (action.amount < 0) {
        if (c.stuns === 0) throw new BattleError(`${c.name} no está aturdido`)
        c.stuns -= 1
        return { next: b, text: `${c.name}: −1 aturdimiento (${c.stuns})`, minor: true }
      }
      c.stuns += 1
      if (c.stuns >= 3) {
        // p.40: tres o más marcadores a la vez = fuera de combate, retirado de la mesa.
        takeOut(b, c, 'knocked-out', true)
        return { next: b, text: `${c.name}: 3 aturdimientos → fuera de combate` }
      }
      return { next: b, text: `${c.name}: aturdido (${c.stuns})`, minor: true }
    }
    case 'casualty': {
      const c = mustFind(b, action.id)
      if (c.status !== 'active') throw new BattleError(`${c.name} ya no está en la mesa`)
      takeOut(b, c, 'casualty', true)
      let by = ''
      if (c.side === 'enemy' && action.by) {
        c.killedBy = action.by
        by = ` (${name(action.by)})`
        if (!b.firstBloodBy) b.firstBloodBy = action.by
      }
      return { next: b, text: `Baja: ${c.name}${by}` }
    }
    case 'leaveTable': {
      const c = mustFind(b, action.id)
      if (c.side !== 'crew') throw new BattleError('Solo la tripulación sale por un borde')
      if (c.status !== 'active') throw new BattleError(`${c.name} ya no está en la mesa`)
      takeOut(b, c, 'left-table', false)
      return { next: b, text: `${c.name} abandona el campo (ronda ${b.round})` }
    }
    case 'arrive': {
      const c = mustFind(b, action.id)
      if (!c.waiting) throw new BattleError(`${c.name} ya está en la mesa`)
      delete c.waiting
      return { next: b, text: `${c.name} entra por vuestro borde` }
    }
    case 'restore': {
      const c = mustFind(b, action.id)
      if (c.status === 'active') throw new BattleError(`${c.name} ya está en la mesa`)
      const was = c.status
      c.status = 'active'
      if (c.side === 'enemy' && (was === 'casualty' || was === 'knocked-out') && c.outRound === b.round) {
        b.casualtiesThisRound = Math.max(0, b.casualtiesThisRound - 1)
        if (c.boss) b.extraMoraleDice = Math.max(0, b.extraMoraleDice - 1)
      }
      if (c.killedBy && b.firstBloodBy === c.killedBy && !b.enemies.some((e) => e !== c && e.killedBy))
        delete b.firstBloodBy
      delete c.outRound
      delete c.killedBy
      return { next: b, text: `${c.name} vuelve a la mesa (corrección)`, minor: true }
    }
    case 'morale': {
      if (b.phase !== 'end') throw new BattleError('La moral se comprueba en la Fase final')
      for (const id of action.bail) {
        const c = mustFind(b, id)
        if (c.side !== 'enemy' || c.status !== 'active') throw new BattleError(`${c.name} no puede huir`)
        // Huir no es una baja: no genera más dados de moral (p.114).
        takeOut(b, c, 'bailed', false)
      }
      if (b.enemy?.stubborn && !b.stubbornUsed && b.casualtiesThisRound > 0) b.stubbornUsed = true
      const dice = action.dice.length ? action.dice.join(', ') : 'sin dados'
      const fled = action.bail.length ? `huyen ${action.bail.map(name).join(', ')}` : 'nadie huye'
      return { next: b, text: `Moral (ronda ${b.round}): ${dice} → ${fled}` }
    }
    case 'event': {
      b.events.push(action.text)
      return { next: b, text: `Battle Event (ronda ${b.round}): ${action.text}` }
    }
    case 'objective': {
      b.objectiveDone = action.done
      return {
        next: b,
        text: action.done ? `Objetivo cumplido (ronda ${b.round})` : 'Objetivo aún sin cumplir',
      }
    }
    case 'sight': {
      b.sightTaken = action.taken
      return {
        next: b,
        text: action.taken ? `Notable Sight recogido: ${b.notableSight ?? '—'}` : 'Notable Sight sin recoger',
      }
    }
    case 'star': {
      if (b.starsUsed.includes(action.star)) throw new BattleError('Esa opción ya se ha usado')
      b.starsUsed.push(action.star)
      if (action.star === 'timeToGo') b.ended = 'time-to-go'
      return {
        next: b,
        text: `Stars of the Story: ${STAR_NAMES[action.star]}`,
        ops: [{ op: 'setStar', star: action.star, used: true }],
      }
    }
    case 'end': {
      b.ended = action.reason
      return { next: b, text: `Fin de la batalla: ${END_LABELS[action.reason]}` }
    }
    case 'reopen': {
      delete b.ended
      return { next: b, text: 'La batalla continúa', minor: true }
    }
    case 'note':
      return { next: b, text: action.text.trim() }
  }
}

function startRound(b: Battle, round: number) {
  b.round = round
  b.phase = 'reaction'
  b.casualtiesThisRound = 0
  b.extraMoraleDice = 0
  for (const c of allCombatants(b)) {
    c.activated = false
    delete c.reactionDie
    delete c.acts
  }
}

export function describeForce(enemies: readonly Combatant[]): string {
  if (enemies.length === 0) return 'ninguno'
  const roles = enemies.filter((e) => e.role).map((e) => `${e.name}`)
  return `${enemies.length} figuras${roles.length ? ` (${roles.join(', ')})` : ''}`
}

/**
 * Final automático (p.114): todos los enemigos fuera, o toda la tripulación fuera. El resto de
 * finales (retirada enemiga, Brief engagement, It's time to go!) los anota el jugador.
 */
export function automaticEnd(b: Battle): EndReason | undefined {
  if (b.stage !== 'rounds') return undefined
  if (b.enemies.length > 0 && b.enemies.every(isOut)) return 'enemy-cleared'
  if (b.crew.length > 0 && b.crew.every(isOut))
    return b.crew.some((c) => c.status === 'left-table') && b.crew.every((c) => c.status === 'left-table')
      ? 'crew-left'
      : 'crew-out'
  return undefined
}
