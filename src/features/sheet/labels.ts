/** Etiquetas de la hoja de campaña (español; términos del libro en inglés). */
import type { CharacterType, ItemKind } from '../../engine/campaign'

export { STATUS_LABELS } from '../../engine/sheet'

export const ITEM_KIND_LABELS: Record<ItemKind, string> = {
  weapon: 'Arma',
  gear: 'Gear',
  gadget: 'Gadget',
  consumable: 'Consumible',
  implant: 'Implante',
  'ship-part': 'Pieza de nave',
}

export const TYPE_LABELS: Record<CharacterType, string> = {
  human: 'Humano',
  'primary-alien': 'Primary Alien',
  bot: 'Bot',
  strange: 'Strange Character',
}
