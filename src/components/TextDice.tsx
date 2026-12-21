/**
 * "Tirar por mí" para los dados que pide un texto sin tabla ni check propios ("1D6+8", "roll 2D6").
 * Es solo un dado: muestra el resultado y no toca la hoja ni el diario.
 */
import { useState } from 'react'
import { findDice, formatDice, normalizeDice, parseDiceNotation, rollDice, type Rng } from '../engine/dice'
import { cryptoRng } from '../lib/random'

interface Props {
  text: string
  /** Fórmulas que ya se tiran en otro sitio (una aparición del texto por cada una). */
  skip?: readonly string[]
  rng?: Rng
}

const key = (formula: string) => formatDice(parseDiceNotation(formula))

export function TextDice({ text, skip = [], rng = cryptoRng }: Props) {
  const [results, setResults] = useState<Record<string, string>>({})
  const pending = findDice(text).map(key)
  for (const s of skip) {
    const i = pending.indexOf(key(s))
    if (i >= 0) pending.splice(i, 1)
  }
  const formulas = [...new Set(pending)]
  if (formulas.length === 0) return null

  const roll = (formula: string) => {
    const spec = normalizeDice(parseDiceNotation(formula))
    const { dice, total } = rollDice(spec, rng)
    const plus = spec.plus ? ` ${spec.plus > 0 ? '+' : '−'} ${Math.abs(spec.plus)}` : ''
    const detail = dice.length > 1 || plus ? `${dice.join(' + ')}${plus} = ` : ''
    setResults((r) => ({ ...r, [formula]: `${detail}${total}` }))
  }

  return (
    <div role="group" aria-label="Dados del texto" className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {formulas.map((f) => (
        <div key={f} className="flex items-center gap-2">
          <button type="button" className="btn-secondary text-sm" onClick={() => roll(f)}>
            Tirar por mí {f}
          </button>
          <output aria-label={`Resultado de ${f}`} className="font-mono text-lg">
            {results[f]}
          </output>
        </div>
      ))}
    </div>
  )
}
