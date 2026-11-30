/**
 * Calculadora opcional de disparo (v3, F3.9). Es una ayuda: calcula umbrales y probabilidades,
 * no tira dados. Puro.
 *
 * To Hit p.44: 1D6 + Combat Skill ≥ 3 (en abierto a 6" o menos), 5 (en abierto dentro del alcance,
 * o en cobertura a 6" o menos), 6 (en cobertura dentro del alcance).
 * Daño p.46: 1D6 + Damage ≥ Toughness, o un 6 natural, deja al objetivo fuera de combate; si no,
 * queda aturdido. Salvación p.46: 1D6 ≥ salvación anula el impacto (queda aturdido igualmente).
 */

export interface ShotInput {
  /** Distancia al objetivo en pulgadas. */
  distance: number
  /** Alcance del arma en pulgadas. */
  range: number
  cover: boolean
}

/** Umbral para impactar, o undefined si el objetivo está fuera de alcance. */
export function hitTarget({ distance, range, cover }: ShotInput): 3 | 5 | 6 | undefined {
  if (distance > range) return undefined
  if (distance <= 6) return cover ? 5 : 3
  return cover ? 6 : 5
}

/** Probabilidad (0-1) de que 1D6 + mod alcance `target`. */
export function chanceAtLeast(target: number, mod: number): number {
  let ok = 0
  for (let face = 1; face <= 6; face++) if (face + mod >= target) ok++
  return ok / 6
}

/** Resultado mínimo del dado para impactar (2-6), o undefined si es imposible. */
export function neededFace(target: number, mod: number): number | undefined {
  const face = Math.max(1, target - mod)
  return face <= 6 ? face : undefined
}

export interface DamageInput {
  damage: number
  toughness: number
  /** Salvación del objetivo (6 = "6+"); se ignora con Piercing contra armadura. */
  save?: number
}

/**
 * Probabilidad de dejar fuera de combate a un objetivo impactado: 6 natural o 1D6 + Damage ≥
 * Toughness, y que falle la salvación si la tiene.
 */
export function casualtyChance({ damage, toughness, save }: DamageInput): number {
  let ok = 0
  for (let face = 1; face <= 6; face++) if (face === 6 || face + damage >= toughness) ok++
  const hit = ok / 6
  return save ? hit * (1 - chanceAtLeast(save, 0)) : hit
}

/** Dado mínimo para dejarlo fuera de combate (antes de la salvación). */
export function damageFace(damage: number, toughness: number): number {
  return Math.min(6, Math.max(1, toughness - damage))
}

export const percent = (p: number) => `${Math.round(p * 100)} %`
