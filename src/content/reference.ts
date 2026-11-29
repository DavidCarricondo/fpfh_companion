/** Referencia de especies y equipo enlazada al contenido empaquetado. */
import { findItemRef, itemReferences, speciesProfiles, type ItemRef } from '../engine/reference'
import { getTable, tables } from './index'

export const species = speciesProfiles(tables)
export const items: readonly ItemRef[] = itemReferences(tables)

export const findItem = (name: string): ItemRef | undefined => findItemRef(items, name)
export const findSpecies = (name: string) => species.find((s) => s.species === name)
export const shipComponents = getTable('ship-components')?.rows ?? []
