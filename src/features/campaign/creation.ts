/** Reglas de la creación guiada (F2.4–F2.6) que usa la pantalla de Creación. */
import { findSpecies } from '../../content/reference'
import { isBot, type Character } from '../../engine/campaign'
import type { SheetOp } from '../../engine/sheet'
import { CREATION_TURN, type Campaign, type LogEntry } from '../../store/types'

/** Tripulantes que subieron Savvy al crearse (cada uno permite una tirada High-tech, p.28). */
export function savvyRaised(c: Character): boolean {
  const base = findSpecies(c.species)?.stats.savvy
  return base !== undefined && c.stats.savvy > base
}

/** Tiradas de High-tech Weapon hechas en lugar de Military Weapon (no las de Background/Class). */
export function highTechSwaps(log: readonly LogEntry[], campaignId: string): number {
  return log.filter(
    (e) =>
      e.campaignId === campaignId &&
      e.turn === CREATION_TURN &&
      !e.undone &&
      !e.parentId &&
      e.stepId === 'creation.equipment.military' &&
      e.roll?.tableId === 'high-tech-weapon',
  ).length
}

/** Operaciones para nombrar Líder: recibe 1 Luck, salvo los Bots (p.24). */
export function leaderOps(campaign: Campaign, id: string): SheetOp[] {
  const ops: SheetOp[] = []
  for (const c of campaign.crew) {
    if (c.isLeader && c.id !== id) {
      ops.push({ op: 'updateCharacter', id: c.id, patch: { isLeader: false } })
      if (!isBot(c) && c.stats.luck > 0)
        ops.push({ op: 'adjustCharacter', id: c.id, field: 'luck', amount: -1 })
    }
  }
  const next = campaign.crew.find((c) => c.id === id)
  if (next && !next.isLeader) {
    ops.push({ op: 'updateCharacter', id, patch: { isLeader: true } })
    if (!isBot(next)) ops.push({ op: 'adjustCharacter', id, field: 'luck', amount: 1 })
  }
  return ops
}
