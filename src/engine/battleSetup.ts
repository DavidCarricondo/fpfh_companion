/**
 * Preparación de la batalla (v3, F3.1–F3.4): tipo de enemigo a partir de su fila, número de
 * enemigos, Especialistas y Lugarteniente, Unique Individuals, armas y tripulación que entra.
 *
 * Reglas: número de enemigos p.92-93 y p.65; Especialistas y Lugartenientes p.93; Unique
 * Individuals p.93 y p.105-106; armas de los enemigos p.104; despliegue p.111. Puro.
 */
import {
  AI_NAMES,
  isAiCode,
  type AiCode,
  type Battle,
  type Combatant,
  type EnemyType,
  type MissionKind,
  type Profile,
} from './battle'
import { isBot, type Character, type Difficulty } from './campaign'
import { normalizeItemName, parseStat } from './reference'
import type { TableRow } from './types'

// --- Lectura de los campos del libro -------------------------------------------------------------

/** "+2" → 2, "-1" → -1, "4\"" → 4, 3 → 3. NaN si no es un número. */
export const parseNumber = (v: string | number | undefined): number => parseStat(v)

/** Panic "1-2" → [1, 2]; "1" → [1, 1]; "0" → [0, 0] (luchan hasta el final). */
export function parsePanic(v: string | number | undefined): [number, number] {
  const text = String(v ?? '0').trim()
  const range = /^(\d+)\s*[-–]\s*(\d+)$/.exec(text)
  if (range) return [Number(range[1]), Number(range[2])]
  const n = parseNumber(text)
  return Number.isFinite(n) && n > 0 ? [1, n] : [0, 0]
}

export interface WeaponCode {
  /** Columna de Enemy Weapons (1-3). */
  column: 1 | 2 | 3
  /** Columna de Specialist (A-C). */
  specialist: 'A' | 'B' | 'C'
}

/** "2 B" → { column: 2, specialist: 'B' }; un arma fija ("Claws (Damage +1)") → undefined. */
export function parseWeaponCode(v: string | number | undefined): WeaponCode | undefined {
  const m = /^\s*([123])\s*([ABC])\s*$/.exec(String(v ?? ''))
  return m ? { column: Number(m[1]) as 1 | 2 | 3, specialist: m[2] as 'A' | 'B' | 'C' } : undefined
}

export const weaponTableId = (code: WeaponCode) => `enemy-weapons-${code.column}`
export const specialistTableId = (code: WeaponCode) => `enemy-specialist-${code.specialist.toLowerCase()}`

/** "Scrap pistol + Blade", "Machine Pistol. Ripper Sword." → lista de armas. */
export function splitWeapons(text: string): string[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!
    if (ch === '(') depth++
    if (ch === ')') depth = Math.max(0, depth - 1)
    // Separadores fuera de paréntesis: "+", "," y el punto final de "Machine Pistol. Ripper Sword."
    const sep = depth === 0 && (ch === '+' || ch === ',' || (ch === '.' && /\s|$/.test(text[i + 1] ?? '')))
    if (sep) {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out.map((s) => s.trim()).filter((s) => s && s !== '-')
}

const fieldText = (row: TableRow, id: string) => {
  const v = row.fields?.[id]
  return v === undefined ? undefined : String(v)
}

/**
 * Tipo de enemigo a partir de una fila de Criminal Elements, Hired Muscle, Interested Parties o
 * Roving Threats. Las reglas especiales que cambian la contabilidad (Fearless, Stubborn, Invasion
 * Threat, modificador a la iniciativa, salvación) se leen del texto: el jugador puede corregirlas.
 */
export function enemyTypeFromRow(tableId: string, row: TableRow): EnemyType {
  const rules = row.detail ?? ''
  const ai = fieldText(row, 'ai')
  const seize = /You are\s*([+\-−]\s*\d+)\s*to\s*Seize the Initiative/i.exec(rules)
  const save = /(\d)\+\s*Saving Throw/i.exec(rules)
  return {
    tableId,
    name: row.result,
    ai: isAiCode(ai) ? ai : 'A',
    panic: parsePanic(row.fields?.panic),
    numbers: parseNumber(row.fields?.numbers) || 0,
    speed: parseNumber(row.fields?.speed) || 0,
    combat: parseNumber(row.fields?.combat) || 0,
    toughness: parseNumber(row.fields?.toughness) || 0,
    weapons: fieldText(row, 'weapons') ?? '',
    ...(rules ? { rules } : {}),
    seizeMod: seize ? parseNumber(seize[1]) : 0,
    fearless: /\bFearless\b/.test(rules) && !/become Fearless/i.test(rules),
    stubborn: /\bStubborn\b/.test(rules),
    invasionThreat: /Invasion Threat/i.test(rules),
    ...(save ? { save: Number(save[1]) } : {}),
  }
}

// --- Número y composición (p.92-93) ---------------------------------------------------------------

/**
 * Ajustes del escenario al número de enemigos que ya se conocen: final de Quest +1 (p.88), Defend
 * +1 (p.90), Rival con Brought friends o Assault +1 (p.91-92), Invasion +2 (p.92), Small
 * encounter −1 (−2 si de entrada os superan en número: lo decide el jugador, p.88).
 */
export function scenarioNumbersMod(
  b: Pick<Battle, 'kind' | 'questFinale' | 'objective' | 'rivalAttack' | 'deployment'>,
): { value: number; parts: string[] } {
  const parts: [string, number][] = []
  if (b.kind === 'quest' && b.questFinale) parts.push(['final de Quest', 1])
  else if (b.objective === 'Defend') parts.push(['Defend', 1])
  if (b.kind === 'rival' && (b.rivalAttack === 'Brought friends' || b.rivalAttack === 'Assault'))
    parts.push([b.rivalAttack, 1])
  if (b.kind === 'invasion') parts.push(['Invasion', 2])
  if (b.deployment === 'Small encounter') parts.push(['Small encounter', -1])
  return {
    value: parts.reduce((a, [, v]) => a + v, 0),
    parts: parts.map(([l, v]) => `${v > 0 ? '+' : '−'}${Math.abs(v)} ${l}`),
  }
}

/**
 * Número final de enemigos a partir del total del check `enemy-numbers` (dado + Numbers + ajustes).
 * Easy: con 5 o más se quita uno básico (p.65).
 */
export function enemyCount(total: number, difficulty: Difficulty): number {
  const n = Math.max(1, total)
  return difficulty === 'easy' && n >= 5 ? n - 1 : n
}

/** 1-2 enemigos: ninguno · 3-6: uno · 7+: dos; Insanity: uno más (p.93). */
export function specialistCount(n: number, difficulty: Difficulty): number {
  return (n >= 7 ? 2 : n >= 3 ? 1 : 0) + (difficulty === 'insanity' ? 1 : 0)
}

/** Con 4 o más enemigos, uno que no sea Especialista es Lugarteniente (p.93). */
export const hasLieutenant = (n: number) => n >= 4

/** ¿Lleva un arma fija en lugar de un código de tabla? (Swarm: "Claws (Damage +1)"). */
export const fixedWeapon = (e: Pick<EnemyType, 'weapons'>) => !parseWeaponCode(e.weapons)

export interface ForceInput {
  enemy: EnemyType
  count: number
  difficulty: Difficulty
  /** Arma de los enemigos básicos (resultado de Enemy Weapons) o la fija del perfil. */
  weapon: string
  /** Arma de los Especialistas (resultado de Specialist). */
  specialistWeapon?: string
  newId: () => string
}

function baseProfile(e: EnemyType, weapons: string[]): Profile {
  return {
    speed: e.speed,
    combat: e.combat,
    toughness: e.toughness,
    weapons,
    ai: e.ai,
    ...(e.save ? { save: e.save } : {}),
  }
}

const hasBlade = (weapons: readonly string[]) => weapons.some((w) => normalizeItemName(w) === 'blade')

/**
 * La fuerza enemiga: una tarjeta por figura (F3.2). Los Especialistas y el Lugarteniente son parte
 * del número, no figuras extra (p.93). Aggressive con Combat Skill mayor que +0 llevan además un
 * Blade (p.104). Lugarteniente: +1 Combat Skill y Blade; con animales sin armas, jefe de manada:
 * solo +1 Combat Skill (p.93). El Lugarteniente es Fearless (p.114).
 */
export function buildForce(input: ForceInput): Combatant[] {
  const { enemy, count, newId } = input
  const specialists = Math.min(count, specialistCount(count, input.difficulty))
  const lieutenant = hasLieutenant(count) && count - specialists > 0
  const animals = fixedWeapon(enemy)
  const extraBlade = enemy.ai === 'A' && enemy.combat > 0
  const withBlade = (ws: string[]) => (extraBlade && !hasBlade(ws) ? [...ws, 'Blade'] : ws)
  const basic = withBlade(splitWeapons(input.weapon))
  const special = withBlade(splitWeapons(input.specialistWeapon || input.weapon))

  const out: Combatant[] = []
  for (let i = 0; i < count; i++) {
    const isSpecialist = i < specialists
    const isLieutenant = !isSpecialist && lieutenant && i === specialists
    const weapons = isSpecialist ? special : basic
    const profile = baseProfile(enemy, [...weapons])
    if (isLieutenant) {
      profile.combat += 1
      if (!animals && !hasBlade(profile.weapons)) profile.weapons.push('Blade')
    }
    out.push({
      id: newId(),
      side: 'enemy',
      name: `${enemy.name} ${i + 1}`,
      ...(isSpecialist
        ? { role: 'specialist' as const }
        : isLieutenant
          ? { role: 'lieutenant' as const }
          : {}),
      refId: enemy.name,
      profile,
      ...(enemy.rules ? { rules: enemy.rules } : {}),
      ...(enemy.fearless || isLieutenant ? { fearless: true } : {}),
      stuns: 0,
      status: 'active',
      activated: false,
    })
  }
  return out
}

/**
 * Valor de un campo de Unique Individual: "-" toma el del enemigo; un número con signo en
 * Toughness o Speed es relativo. En las filas "plantilla" (las que dejan Speed en "-": Enemy
 * Bruiser, Heavy y Boss) también el Combat Skill es relativo al enemigo (p.105-106).
 */
function uniqueStat(raw: string | undefined, base: number, relative: boolean): number {
  if (raw === undefined || raw.trim() === '-' || raw.trim() === '') return base
  const n = parseNumber(raw)
  if (!Number.isFinite(n)) return base
  return relative ? base + n : n
}

/** Unique Individual a partir de su fila (p.105-106). Siempre Fearless; va además de los enemigos. */
export function uniqueFromRow(row: TableRow, enemy: EnemyType, newId: () => string): Combatant {
  const f = (id: string) => fieldText(row, id)
  const template = f('speed')?.trim() === '-'
  const signed = (v: string | undefined) => !!v && /^[+\-−]/.test(v.trim())
  const ai = f('ai')
  const rules = row.detail ?? ''
  const save = /(\d)\+\s*Saving Throw/i.exec(rules)
  const profile: Profile = {
    speed: uniqueStat(f('speed'), enemy.speed, signed(f('speed'))),
    combat: uniqueStat(f('combat'), enemy.combat, template),
    toughness: uniqueStat(f('toughness'), enemy.toughness, signed(f('toughness'))),
    weapons: splitWeapons(f('weapons') ?? ''),
    ai: isAiCode(ai) ? ai : enemy.ai,
    luck: parseNumber(row.fields?.luck) || 0,
    ...(save ? { save: Number(save[1]) } : {}),
  }
  return {
    id: newId(),
    side: 'enemy',
    name: row.result,
    role: 'unique',
    refId: row.result,
    profile,
    ...(rules ? { rules } : {}),
    fearless: true,
    ...(/extra Morale die/i.test(rules) ? { boss: true } : {}),
    stuns: 0,
    status: 'active',
    activated: false,
  }
}

// --- Despliegue (p.111) ---------------------------------------------------------------------------

export interface DeploymentPlan {
  ai: AiCode
  /** Tamaño de cada grupo. Vacío con Guardian: van pegados a su figura. */
  groups: number[]
  /** Separación entre grupos y entre figuras del grupo, en pulgadas. */
  groupGap?: number
  memberGap: string
}

/** Grupos de despliegue según la IA (p.111). */
export function deploymentPlan(ai: AiCode, count: number): DeploymentPlan {
  const even = (parts: number) => {
    const out: number[] = []
    for (let i = 0; i < parts; i++) out.push(Math.floor(count / parts) + (i < count % parts ? 1 : 0))
    return out.filter((n) => n > 0)
  }
  switch (ai) {
    case 'A':
    case 'R':
      return { ai, groups: count ? [count] : [], memberGap: '1"' }
    case 'T':
    case 'D':
      return { ai, groups: even(3), groupGap: 8, memberGap: '1-2"' }
    case 'C':
      return { ai, groups: even(2), groupGap: 6, memberGap: '1.5-2"' }
    case 'B': {
      const groups = Array.from({ length: Math.floor(count / 2) }, () => 2)
      if (count % 2) groups.push(1)
      return { ai, groups, memberGap: '2"' }
    }
    case 'G':
      return { ai, groups: [], memberGap: '3"' }
  }
}

export const aiLabel = (ai: AiCode) => `${AI_NAMES[ai]} (${ai})`

// --- Tripulación (F3.4) ---------------------------------------------------------------------------

/** Tripulantes que pueden ir a la batalla: en activo (Sick Bay y suspendidos fuera, p.76). */
export function eligibleCrew(crew: readonly Character[]): Character[] {
  return crew.filter((c) => c.status === 'active')
}

export function crewWeapons(c: Character): string[] {
  return c.equipment.filter((i) => i.kind === 'weapon' && !i.damaged).map((i) => i.name)
}

/** Figura de la tripulación para la batalla, con su perfil de la hoja. */
export function crewCombatant(c: Character): Combatant {
  const soulless = normalizeItemName(c.species) === 'soulless'
  const assault = normalizeItemName(c.species) === 'assault bot'
  // Blindaje integrado (p.46): Bots, Soulless y De-converted 6+, Assault Bot 5+.
  const builtIn = assault ? 5 : isBot(c) || soulless || /de-converted/i.test(c.species) ? 6 : undefined
  return {
    id: c.id,
    side: 'crew',
    name: c.name,
    refId: c.id,
    profile: {
      reactions: c.stats.reactions,
      speed: c.stats.speed,
      combat: c.stats.combat,
      toughness: c.stats.toughness,
      weapons: crewWeapons(c),
      luck: c.stats.luck,
      ...(builtIn ? { save: builtIn } : {}),
    },
    ...(normalizeItemName(c.species) === 'feral' ? { feral: true } : {}),
    stuns: 0,
    status: 'active',
    activated: false,
  }
}

/** Avisos al elegir quién entra (F3.4). */
export function crewWarnings(
  selected: readonly Character[],
  max: number,
  scenario: { kind: MissionKind; rivalAttack?: string; deployment?: string },
): string[] {
  const out: string[] = []
  if (selected.length > max) out.push(`Como mucho ${max} tripulantes (tamaño de campaña, p.63).`)
  for (const c of selected) if (crewWeapons(c).length === 0) out.push(`${c.name} va sin arma.`)
  if (scenario.kind === 'rival' && scenario.rivalAttack === 'Ambush')
    out.push('Ambush: despliegas un tripulante menos de lo normal y no puedes tomar la iniciativa (p.91).')
  if (scenario.deployment === 'Small encounter')
    out.push('Small encounter: un tripulante al azar se queda fuera de esta batalla (p.88).')
  return out
}
