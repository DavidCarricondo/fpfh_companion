# Trabajos de Patrón: de la oferta al cobro (propuesta "C")

Dic 1, 2026 · Estado: **propuesta**, pendiente de aprobar. Cuando se apruebe, se resume en `docs/SPEC.md` (lista de cambios y §5.4) en el mismo PR que la implemente.

## 1. Problema

Desde `fix/rivals`, la app ya sabe cuándo hay ofertas: un Find a Patron con éxito crea uno o dos Patrones «Por determinar», y la tabla Patron les pone el tipo. La tarjeta «Mundo actual» de la fase Mundo enseña los Patrones locales y el plazo de cada trabajo.

Pero el **trabajo** sigue sin seguimiento:

- Las tiradas de Danger Pay, Time Frame, Benefits, Hazards y Conditions solo quedan en el diario. El trabajo se escribe a mano en Hoja → Contactos («+ Trabajo ofrecido»).
- El plazo empieza siempre en el turno actual; Time Frame no lo calcula. Un trabajo «Any time.» no se puede representar, porque `Job.deadlineTurn` es obligatorio.
- "Aceptar o rechazar el trabajo" no tiene ningún control. La app no sabe qué trabajo está en curso.
- El check `get-paid` cobra el Danger Pay del **primer** Patrón que tenga un trabajo, no el del aceptado (`src/engine/checks.ts`).
- Nada cierra el trabajo tras la batalla: ni el éxito, ni el fracaso, ni el plazo vencido de un trabajo aceptado.

## 2. Objetivo

Que un trabajo de Patrón pase por la app de principio a fin sin volver a teclear lo que ya se tiró: **oferta → aceptado o rechazado → batalla → cobro y cierre**, con caducidad visible. Sigue la regla del 80 %: lo condicional o ambiguo se queda en texto.

Fuera de alcance: modelar los efectos de cada Benefit, Hazard o Condition (Security Team, VIP, Busy…). Se guardan por nombre y la tarjeta los muestra; se aplican a mano.

## 3. Reglas de las que parte (texto ya transcrito y verificado)

Todo sale de las notas y filas de `patron`, `danger-pay`, `time-frame`, `patron-benefits`, `patron-hazards` y `patron-conditions` (pp.83-84). No se añade nada que no esté ahí.

- **Orden:** D10 en Patron, Danger Pay y Time Frame; después, un D10 por cada categoría (Benefits, Hazards, Conditions).
- **Umbral de cada categoría:** 8+, salvo Benefits 5+ con Wealthy Individual, Hazards 5+ con Secretive Group y Conditions 5+ con Corporation. Si se alcanza, se tira en la subtabla.
- **Modificadores:** +1 a Danger Pay con Corporation y +1 a Time Frame con Secretive Group (ambos con tope en 10+).
- **Danger Pay** se suma a la paga normal. Salvo que se diga otra cosa, se cobra aunque la misión falle, pero solo si se intenta.
- **Time Frame** es el número de turnos para terminar el trabajo. Si no se ha hecho cuando se acaba el tiempo, cuenta como fracaso.
- **Benefits** se cobran SOLO si la misión sale bien. Si ya has trabajado para ese Patrón, el Benefit (si lo había) es siempre el mismo.
- La fila **Persistent** de Benefits existe como resultado. Su efecto sobre `Patron.persistent` no se debe dar por hecho: se confirma con el texto del libro antes de modelarlo (§9).

## 4. Modelo de datos

```ts
interface Job {
  dangerPay: number
  /** Texto de la fila si no es un número fijo (p. ej. "+3 credits and roll twice"). */
  dangerPayNote?: string
  /** Turno en que se ofreció. */
  offeredTurn: number
  /** Último turno para completarlo; sin valor = "Any time.". */
  deadlineTurn?: number
  benefits?: string
  hazards?: string
  conditions?: string
  status: 'offered' | 'accepted' | 'done' | 'failed'
}

interface Patron {
  // …lo de ahora, más:
  /** Benefit del primer trabajo; se repite en los siguientes (p.83). */
  benefit?: string
}
```

- Sale `timeTurns`: se deduce de `deadlineTurn − offeredTurn`.
- **Migración** (siguiente `schemaVersion`, en Dexie y en las copias, con la misma función pura): `status: 'offered'`, `offeredTurn = deadlineTurn − timeTurns + 1` (como mínimo 1) y se borra `timeTurns`. Test con una copia de la versión anterior en `src/db/fixtures/`.
- `job-offer` (automation.ts) pasa a ser: hay un Find a Patron con éxito este turno, o algún trabajo con `status: 'offered'` y plazo vigente.

## 5. Flujo

### 5.1 "Generar cada oferta de Patrón" (`world.jobs.roll`)

Un panel de paso (como los de M8), uno por cada Patrón local cuyo trabajo aún no está completo:

1. **Patron.** Ya funciona: la tabla pone el tipo (`patronType`).
2. **Danger Pay.** El modificador +1 de Corporation viene propuesto y se puede desactivar (F2.7). Al confirmar la fila: «+N credit(s)» pone `dangerPay = N`. «+3 credits and roll twice» pone `dangerPay = 3` y guarda el texto en `dangerPayNote`, sin interpretarlo (§9).
3. **Time Frame.** El +1 de Secretive Group viene propuesto. Fila → plazo, con T = turno actual:
   - «This campaign turn.» → `deadlineTurn = T`
   - «This or the next campaign turn.» → `T + 1`
   - «This or the following 2 campaign turns.» → `T + 2`
   - «Any time.» → sin `deadlineTurn`
4. **Benefits, Hazards, Conditions.** Para cada una, un D10 contra su umbral (§3), que la app calcula según el tipo del Patrón. Si se alcanza, se abre la subtabla y la fila confirmada se copia al campo. Si el Patrón ya tiene `benefit`, se usa ese en vez de tirar Benefits.

Técnicamente, los pasos 2-4 son efectos de paso nuevos en `stepEffects`, del mismo estilo que `patronType`: `jobDangerPay`, `jobTimeFrame` y `jobField` (benefits, hazards o conditions). Escriben en el trabajo del Patrón que se está generando, que se elige en el panel; por defecto, el primero sin trabajo completo. Cada uno con su vista previa y su deshacer.

### 5.2 "Aceptar o rechazar el trabajo" (`world.jobs.accept`)

- Una fila por oferta, con los botones **Aceptar** y **Rechazar**.
- Aceptar: `status: 'accepted'`, y el flag `patron-job` del turno queda deducido. Con 6+ en Find a Patron hay dos ofertas («elige uno de los trabajos»): al aceptar una, la otra se rechaza.
- Rechazar: se quita el trabajo; el Patrón se queda como contacto.

### 5.3 Batalla y post-batalla

- `get-paid` usa el Danger Pay del trabajo **aceptado**, no el del primero que encuentre.
- El resultado de la batalla de Patrón (flag `battle-won` o resumen de v3) cierra el trabajo: `done` si se gana y `failed` si no.
- Con `done` y Benefit, la tarjeta recuerda que el Benefit se cobra (sin automatizar su efecto).
- `post.*` / Nuevo turno: un trabajo `accepted` con `deadlineTurn < turno` pasa a `failed`, con su línea en el diario.

### 5.4 Visibilidad

- Tarjeta «Mundo actual»: estado del trabajo (ofrecido, aceptado, hecho, fallido), plazo (ya está hecho, más «Sin plazo» para «Any time.») y `dangerPayNote` si existe.
- Avisos (F2.17): solo avisan de trabajos `accepted` que vencen este turno o ya han vencido. Un trabajo `offered` caducado se muestra como caducado, sin aviso.
- Contactos: el editor de trabajo añade estado, «Sin plazo» y la nota de Danger Pay.

## 6. Diario

Cada paso es una confirmación con su parche, como el resto de efectos. Ejemplos: «Corporation: Danger Pay 2», «Corporation: plazo hasta el turno 5», «Corporation: Hazards → VIP», «Trabajo aceptado: Corporation», «Trabajo fallido (plazo): Corporation».

## 7. Tests

- Motor: un test por efecto nuevo (filas → campos del trabajo), umbrales por tipo de Patrón, plazo por fila de Time Frame, `job-offer` con `status`, `get-paid` con el trabajo aceptado, caducidad al cambiar de turno, migración.
- Interfaz: el flujo completo en `automation.test.tsx` (Find a Patron 5 → tipo → Danger Pay → Time Frame → aceptar → batalla ganada → cobro → trabajo hecho).

## 8. Criterios de aceptación

- [ ] Un trabajo se completa sin escribir a mano ningún campo que salga de una tirada.
- [ ] Time Frame fija el plazo y «Any time.» se ve como «Sin plazo».
- [ ] Solo un trabajo aceptado a la vez; `get-paid` cobra su Danger Pay.
- [ ] Un trabajo aceptado que no se hace en plazo pasa a fallido y queda anotado.
- [ ] Las copias de la versión anterior se importan bien.

## 9. Preguntas abiertas (hay que mirarlas en el libro)

1. «+3 credits and roll twice» (Danger Pay): ¿se tira dos veces en Danger Pay y se suma, o se refiere a otra tabla? Mientras no se sepa, queda en `dangerPayNote`.
2. La fila **Persistent** de Benefits: ¿marca al Patrón como Persistent (te sigue entre mundos)? Si es así, sería un efecto más.
3. Con dos ofertas (Find a Patron 6+), ¿el Patrón descartado se queda como contacto conocido? Hoy se anotan los dos y el jugador quita el que no quiera.
4. ¿Un trabajo «Any time.» sigue en pie si viajas a otro mundo? Hoy los Patrones no Persistent se quedan en su mundo.
5. ¿Qué cuenta como «intentar» la misión para cobrar Danger Pay cuando se falla? ¿Basta con haber jugado la batalla?
