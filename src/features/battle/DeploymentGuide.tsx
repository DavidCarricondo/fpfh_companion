/**
 * Guía de despliegue según la IA (F3.3): ficha de la IA, esquema de grupos, distancia mínima de
 * 18" y borde de entrada sorteado (p.111).
 */
import { AI_NAMES, type AiCode, type Battle } from '../../engine/battle'
import { deploymentPlan } from '../../engine/battleSetup'
import { rollDie } from '../../engine/dice'
import { cryptoRng } from '../../lib/random'
import { aiRow, EDGE_LABELS } from './format'

/** Ficha de la IA (p.42-43): cómo se mueve y actúa el enemigo. */
export function AiCard({ ai }: { ai: AiCode }) {
  const row = aiRow(ai)
  return (
    <div className="space-y-1 rounded-lg border border-slate-700 p-3 text-sm">
      <h3 className="font-semibold">
        IA {AI_NAMES[ai]} ({ai}) <span className="font-normal text-slate-400">· p.42-43</span>
      </h3>
      <p className="text-slate-300">{row?.detail ?? 'Sin ficha en el contenido.'}</p>
    </div>
  )
}

/** Esquema: la mesa con el borde enemigo arriba y los grupos en su tercio. */
function Diagram({ groups }: { groups: number[] }) {
  const w = 300
  const h = 160
  const gx = (i: number) => (w / (groups.length + 1)) * (i + 1)
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full max-w-md" role="img" aria-label="Esquema de despliegue">
      <rect
        x="1"
        y="1"
        width={w - 2}
        height={h - 2}
        fill="none"
        stroke="currentColor"
        className="text-slate-600"
      />
      <text x={w / 2} y="14" textAnchor="middle" className="fill-slate-400 text-[10px]">
        Borde enemigo
      </text>
      <text x={w / 2} y={h - 6} textAnchor="middle" className="fill-slate-400 text-[10px]">
        Tu borde
      </text>
      <line
        x1="10"
        x2={w - 10}
        y1={h / 2 + 10}
        y2={h / 2 + 10}
        strokeDasharray="4 4"
        className="stroke-slate-700"
      />
      <text x="12" y={h / 2 + 6} className="fill-slate-500 text-[9px]">
        ≥ 18" entre fuerzas
      </text>
      {groups.map((n, i) => (
        <g key={i}>
          {Array.from({ length: n }, (_, k) => (
            <circle key={k} cx={gx(i) + (k - (n - 1) / 2) * 9} cy={40} r="3.5" className="fill-rose-400" />
          ))}
          <text x={gx(i)} y={58} textAnchor="middle" className="fill-slate-300 text-[9px]">
            {n}
          </text>
        </g>
      ))}
    </svg>
  )
}

export function DeploymentGuide({
  battle,
  onEdge,
}: {
  battle: Battle
  onEdge(edge: number, text: string): void
}) {
  const ai = battle.enemy?.ai
  if (!ai) return <p className="text-sm text-slate-400">Elige primero el enemigo.</p>
  const count = battle.enemies.filter((e) => e.role !== 'unique').length || battle.forcePlan.count || 0
  const plan = deploymentPlan(ai, count)
  const row = aiRow(ai)
  return (
    <div className="space-y-3">
      <p className="text-sm">
        <span className="font-medium">{AI_NAMES[ai]}:</span>{' '}
        {row?.fields?.deployment ?? 'Van pegados a la figura que protegen (3").'}
        {plan.groupGap ? ` Grupos a ${plan.groupGap}" entre sí.` : ''}
      </p>
      {plan.groups.length > 0 && <Diagram groups={plan.groups} />}
      <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-300">
        <li>Sortea el borde por el que entras; el enemigo, en el opuesto.</li>
        <li>Despliega primero al enemigo y luego a tu tripulación.</li>
        <li>Ninguna figura a menos de 18" de una del bando contrario al empezar.</li>
        {battle.enemies.some((e) => e.role === 'unique' && e.profile.ai === 'G') && (
          <li>
            El Unique Individual con IA Guardian va pegado al Lugarteniente (o a una figura no Especialista).
          </li>
        )}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            const edge = rollDie(4, cryptoRng)
            onEdge(edge, `Borde de entrada sorteado: ${EDGE_LABELS[edge]}`)
          }}
        >
          Sortear borde
        </button>
        {battle.edge && (
          <span>
            Entras por el borde <strong>{EDGE_LABELS[battle.edge]}</strong>; el enemigo, por el opuesto.
          </span>
        )}
      </div>
      <AiCard ai={ai} />
    </div>
  )
}
