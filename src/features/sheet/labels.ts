/** Etiquetas de la hoja de campaña (español; términos del libro en inglés). */
import type { CharacterStatus, CharacterType, ItemKind } from '../../engine/campaign'

export const ITEM_KIND_LABELS: Record<ItemKind, string> = {
  weapon: 'Arma',
  gear: 'Gear',
  gadget: 'Gadget',
  consumable: 'Consumible',
  implant: 'Implante',
  'ship-part': 'Pieza de nave',
}

export const STATUS_LABELS: Record<CharacterStatus, string> = {
  active: 'En activo',
  'sick-bay': 'Sick Bay',
  suspended: 'Suspendido',
  dead: 'Muerto',
  left: 'Se marchó',
}

export const TYPE_LABELS: Record<CharacterType, string> = {
  human: 'Humano',
  'primary-alien': 'Primary Alien',
  bot: 'Bot',
  strange: 'Strange Character',
}
