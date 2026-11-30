/**
 * Parches de estado para deshacer (spec F2.11). Cada cambio de la hoja guarda sus parches de Immer
 * (ida y vuelta) en la entrada del diario; deshacer aplica los inversos.
 *
 * Deshacer una entrada antigua solo es seguro si ninguna entrada posterior tocó lo mismo:
 * `patchesOverlap` lo comprueba con "claves" de lo que toca cada parche (raíz + elemento).
 */
import { applyPatches, enablePatches, produceWithPatches, type Draft, type Patch } from 'immer'

enablePatches()

export interface JsonPatch {
  op: 'add' | 'remove' | 'replace'
  path: (string | number)[]
  value?: unknown
}

export interface StatePatch {
  forward: JsonPatch[]
  inverse: JsonPatch[]
}

/** Aplica `recipe` sobre `base` y devuelve el resultado con sus parches. */
export function produceWithStatePatch<T extends object>(
  base: T,
  recipe: (draft: Draft<T>) => void,
): { next: T; patch: StatePatch } {
  const [next, forward, inverse] = produceWithPatches(base, recipe)
  return { next, patch: { forward: forward.map(toJson), inverse: inverse.map(toJson) } }
}

function toJson(p: Patch): JsonPatch {
  return { op: p.op, path: [...p.path], ...('value' in p ? { value: p.value as unknown } : {}) }
}

/** Revierte un parche sobre un objeto (o un borrador de Immer, que se modifica en el sitio). */
export function revertPatch<T extends object>(target: T, patch: StatePatch): T {
  return applyPatches(target, [...patch.inverse] as Patch[])
}

interface Key {
  root: string
  /** Elemento o propiedad concreta; sin `sub` ni `from` = toda la raíz. */
  sub?: string | number
  /** Todos los índices desde aquí (cambio de longitud de un array). */
  from?: number
}

function keyOf(p: JsonPatch): Key {
  const [root, sub] = p.path
  if (root === undefined) return { root: '' }
  const r = String(root)
  if (sub === undefined) return { root: r }
  if (sub === 'length') return typeof p.value === 'number' ? { root: r, from: p.value } : { root: r }
  // Insertar o quitar un elemento desplaza todos los que van detrás.
  if (typeof sub === 'number' && p.path.length === 2 && p.op !== 'replace') return { root: r, from: sub }
  return { root: r, sub }
}

function whole(k: Key): boolean {
  return k.sub === undefined && k.from === undefined
}

function keysOverlap(a: Key, b: Key): boolean {
  if (a.root === '' || b.root === '') return true
  if (a.root !== b.root) return false
  if (whole(a) || whole(b)) return true
  if (a.from !== undefined && b.from !== undefined) return true
  if (a.from !== undefined) return typeof b.sub === 'number' && b.sub >= a.from
  if (b.from !== undefined) return typeof a.sub === 'number' && a.sub >= b.from
  return a.sub === b.sub
}

const keysOf = (p: StatePatch): Key[] => [...p.forward, ...p.inverse].map(keyOf)

/** ¿Tocan los dos parches algo en común? */
export function patchesOverlap(a: StatePatch, b: StatePatch): boolean {
  const kb = keysOf(b)
  return keysOf(a).some((x) => kb.some((y) => keysOverlap(x, y)))
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null

/**
 * Deja `draft` igual que `next` tocando solo lo que cambia, para que los parches de Immer sean
 * pequeños (un campo, no el objeto entero). `next` es un valor plano (JSON).
 */
export function syncDraft(
  draft: Record<string, unknown> | unknown[],
  next: Record<string, unknown> | unknown[],
) {
  if (Array.isArray(draft) && Array.isArray(next)) {
    if (draft.length > next.length) draft.length = next.length
    next.forEach((v, i) => syncValue(draft as unknown[], i, v))
    return
  }
  const d = draft as Record<string, unknown>
  const n = next as Record<string, unknown>
  for (const k of Object.keys(d)) if (!(k in n)) delete d[k]
  for (const [k, v] of Object.entries(n)) syncValue(d, k, v)
}

function syncValue(target: Record<string, unknown> | unknown[], key: string | number, v: unknown) {
  const t = target as Record<string | number, unknown>
  const cur = t[key]
  if (isObject(cur) && isObject(v) && Array.isArray(cur) === Array.isArray(v)) {
    syncDraft(cur as Record<string, unknown>, v as Record<string, unknown>)
  } else if (cur !== v) {
    t[key] = v
  }
}
