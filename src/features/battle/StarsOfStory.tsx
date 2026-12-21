/**
 * Stars of the Story (p.67, F3.12): cada opción se usa una vez por campaña; al usarla se marca
 * en la hoja. Con Insanity no hay.
 */
import { useState } from 'react'
import { TextDice } from '../../components/TextDice'
import { STARS } from '../../engine/campaign'
import { STAR_NAMES, type Battle } from '../../engine/battle'
import type { Campaign } from '../../store/types'
import { Box } from './common'
import { useBattleAct } from './hooks'

const STAR_TEXT = {
  timeToGo: 'Termina la batalla ya: todos los que quedan escapan (no mantienes el campo).',
  lookedWorse: 'Ignora una tirada en la tabla de heridas: se recupera enseguida.',
  mate: 'Añade un personaje nuevo, a 6" o menos de cualquier borde; puede actuar ya.',
  luckyShot: 'Un disparo fallado pasa a ser impacto (un solo disparo).',
  rainyDay: 'Suma 1D6+5 créditos (anótalos en la Hoja).',
} as const

export function StarsOfStory({ campaign, battle }: { campaign: Campaign; battle: Battle }) {
  const act = useBattleAct(battle.id)
  const [open, setOpen] = useState(false)
  if (campaign.settings.difficulty === 'insanity') return null
  const left = STARS.filter((s) => !campaign.starsOfTheStory[s])
  return (
    <Box
      title="Stars of the Story"
      aside={
        <button
          type="button"
          className="btn-ghost min-h-9 text-xs"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
        >
          {open ? 'Ocultar' : `Mostrar (${left.length})`}
        </button>
      }
    >
      {open && left.length === 0 && <p className="text-sm text-slate-400">Ya se han usado todas.</p>}
      {open && (
        <ul className="space-y-2">
          {left.map((s) => (
            <li key={s}>
              <button
                type="button"
                className="btn-secondary w-full justify-start text-left"
                onClick={() => {
                  if (window.confirm(`¿Usar "${STAR_NAMES[s]}"? Solo se puede una vez por campaña.`))
                    act({ type: 'star', star: s })
                }}
              >
                {STAR_NAMES[s]}
              </button>
              <p className="mt-0.5 text-xs text-slate-400">{STAR_TEXT[s]}</p>
              <TextDice text={STAR_TEXT[s]} />
            </li>
          ))}
        </ul>
      )}
    </Box>
  )
}
