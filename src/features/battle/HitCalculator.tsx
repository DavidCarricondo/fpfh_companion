/**
 * Calculadora opcional (F3.9): umbral para impactar según distancia y cobertura (p.44) y daño
 * contra Toughness (p.46). Es una ayuda: no tira dados.
 */
import { useState } from 'react'
import { getTable } from '../../content'
import type { Battle } from '../../engine/battle'
import {
  casualtyChance,
  chanceAtLeast,
  damageFace,
  hitTarget,
  neededFace,
  percent,
} from '../../engine/combatCalc'
import { parseStat } from '../../engine/reference'
import { Box } from './common'

const num = (v: string) => (Number.isFinite(Number(v)) ? Number(v) : 0)

export function HitCalculator({ battle }: { battle: Battle }) {
  const [open, setOpen] = useState(false)
  const weapons = (getTable('weapons')?.rows ?? []).filter((r) => r.fields?.range !== 'Brawl')
  const [weapon, setWeapon] = useState('')
  const [range, setRange] = useState('24')
  const [distance, setDistance] = useState('10')
  const [cover, setCover] = useState(false)
  const [combat, setCombat] = useState('0')
  const [mod, setMod] = useState('0')
  const [damage, setDamage] = useState('0')
  const [toughness, setToughness] = useState(String(battle.enemy?.toughness ?? 4))
  const [save, setSave] = useState(battle.enemy?.save ? String(battle.enemy.save) : '')

  const target = hitTarget({ distance: num(distance), range: num(range), cover })
  const totalMod = num(combat) + num(mod)
  const face = target ? neededFace(target, totalMod) : undefined
  const hit = target ? chanceAtLeast(target, totalMod) : 0
  const kill = casualtyChance({
    damage: num(damage),
    toughness: num(toughness),
    ...(save ? { save: num(save) } : {}),
  })

  return (
    <Box
      title="Calculadora de disparo"
      aside={
        <button
          type="button"
          className="btn-ghost min-h-9 text-xs"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
        >
          {open ? 'Ocultar' : 'Mostrar'}
        </button>
      }
    >
      {open && (
        <div className="space-y-3 text-sm">
          <label className="flex flex-col gap-1">
            Arma
            <select
              className="field"
              value={weapon}
              onChange={(e) => {
                setWeapon(e.target.value)
                const row = weapons.find((r) => r.result === e.target.value)
                if (row?.fields) {
                  setRange(String(parseStat(row.fields.range) || 0))
                  setDamage(String(parseStat(row.fields.damage) || 0))
                }
              }}
            >
              <option value="">— manual —</option>
              {weapons.map((r) => (
                <option key={r.result} value={r.result}>
                  {r.result}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['Distancia (")', distance, setDistance],
                ['Alcance (")', range, setRange],
                ['Combat Skill', combat, setCombat],
                ['Otros mod. al impacto', mod, setMod],
                ['Damage', damage, setDamage],
                ['Toughness', toughness, setToughness],
              ] as const
            ).map(([label, value, set]) => (
              <label key={label} className="flex flex-col gap-1">
                {label}
                <input type="number" className="field" value={value} onChange={(e) => set(e.target.value)} />
              </label>
            ))}
            <label className="flex flex-col gap-1">
              Salvación (vacío = ninguna)
              <input
                type="number"
                min={2}
                max={6}
                className="field"
                value={save}
                onChange={(e) => setSave(e.target.value)}
              />
            </label>
            <label className="flex min-h-11 items-center gap-2 self-end">
              <input
                type="checkbox"
                checked={cover}
                onChange={(e) => setCover(e.target.checked)}
                className="size-5 accent-sky-500"
              />
              En cobertura
            </label>
          </div>
          <output className="block space-y-1 rounded-lg border border-slate-700 p-2" aria-live="polite">
            {target ? (
              <p>
                Impacta con <strong>{target}+</strong>
                {face ? (
                  <>
                    {' '}
                    (sacar {face}+ en el dado · {percent(hit)})
                  </>
                ) : (
                  ' (imposible con estos modificadores)'
                )}
              </p>
            ) : (
              <p>Fuera de alcance.</p>
            )}
            <p>
              Si impacta: fuera de combate con {damageFace(num(damage), num(toughness))}+ o un 6 natural
              {save ? ` y fallando la salvación ${save}+` : ''} · {percent(kill)}
            </p>
            {target && face && <p className="text-slate-400">Por disparo: {percent(hit * kill)}</p>}
          </output>
          <p className="text-xs text-slate-500">
            p.44 y p.46 · Heavy −1 si movió; Snap Shot +1 a 6" o menos.
          </p>
        </div>
      )}
    </Box>
  )
}
