# Trabajos de Patrón: de la oferta al cobro (propuesta "C")

Dic 1, 2026 · Estado: **implementada** (resumen en `docs/SPEC.md`, lista de cambios y §5.4). Añadidos de la implementación: `JobOffer.rolled` (partes ya generadas, para distinguir «Any time.» de «sin tirar») y `resolvedTurn` (turno en que se cerró).

## 1. Problema

- Las tiradas de Danger Pay, Time Frame, Benefits, Hazards y Conditions solo quedan en el diario. El trabajo se escribe a mano en Hoja → Contactos.
- El plazo empieza siempre en el turno actual; Time Frame no lo calcula. «Any time.» no se puede representar, porque `Job.deadlineTurn` es obligatorio.
- "Aceptar o rechazar el trabajo" no tiene control. La app no sabe qué trabajo está en curso.
- `get-paid` cobra el Danger Pay del **primer** Patrón que tenga un trabajo, no el del aceptado, y no aplica «roll twice».
- Nada cierra el trabajo tras la batalla, ni resuelve el estado del Patrón (paso «2. Patrones»).
- **El modelo mezcla ofertas y contactos.** Hoy el trabajo cuelga de `Patron.job`, así que para tener una oferta hay que tener un contacto. Desde `fix/rivals` (parte B), un Find a Patron con éxito incluso añade Patrones «Por determinar» a la lista de contactos. **Esto no es correcto** (§3.2): recibir una oferta no hace al Patrón contacto. La parte B se corrige con esta propuesta.

## 2. Objetivo

Que un trabajo de Patrón pase por la app de principio a fin sin volver a teclear lo que ya se tiró: **oferta → aceptada o rechazada → batalla → cobro → estado del Patrón**, con caducidad visible y respetando qué es un contacto y qué no. Sigue la regla del 80 %: lo condicional o ambiguo se queda en texto.

Fuera de alcance: modelar los efectos de cada Benefit, Hazard o Condition, salvo los cuatro que cambian el flujo (Persistent, Demanding, Vengeful y One-time Contract, §3.4). El resto se guarda por nombre y se aplica a mano.

## 3. Reglas

### 3.1 Tablas (texto transcrito y verificado, pp.83-84)

- **Orden:** D10 en Patron, Danger Pay y Time Frame; después, un D10 por cada categoría (Benefits, Hazards, Conditions).
- **Umbral de cada categoría:** 8+, salvo Benefits 5+ con Wealthy Individual, Hazards 5+ con Secretive Group y Conditions 5+ con Corporation. Si se alcanza, se tira en la subtabla.
- **Modificadores:** +1 a Danger Pay con Corporation y +1 a Time Frame con Secretive Group (ambos con tope en 10+).
- **Danger Pay** se suma a la paga normal. Salvo que se diga otra cosa, se cobra aunque la misión falle, pero solo si se intenta.
- **Time Frame** es el número de turnos para terminar el trabajo. Si se acaba el tiempo sin hacerlo, cuenta como fracaso.
- **Benefits** se cobran SOLO si la misión sale bien. Si ya has trabajado para ese Patrón, el Benefit (si lo había) es siempre el mismo. Lectura confirmada por el usuario: el Benefit se fija con la **primera oferta** y se mantiene en las siguientes, se cumpla o no el trabajo.

### 3.2 Ofertas y contactos (respuestas del usuario, pp.77, 72 y 119)

- **Find a Patron** (p.77): con 5+ hay una oferta y con 6+ dos. Con 6+, **si ya tienes Patrones como contacto**, una de las dos ofertas es de un contacto elegido al azar y la otra de un Patrón nuevo. Sin contactos, las dos son de Patrones nuevos.
- **Una oferta no hace al Patrón contacto.** Un Patrón solo entra en tus contactos en el paso post-batalla «Resolve Patron Status» (p.119): si completas su misión con éxito, puedes añadirlo como contacto en ese planeta, salvo con One-time Contract.
- **Patrón nuevo rechazado**, o cuyo plazo se acaba sin hacer el trabajo: no se guarda.
- **Patrón nuevo aceptado:** pasa a contactos solo tras un éxito. Si la misión falla, no se añade, y si tenía la condición **Vengeful** se convierte en **Rival**.
- **Patrón que ya era contacto:** sigue siéndolo aunque rechaces su oferta; ninguna regla lo quita.
- **Viajar** (p.72): se pierden todos los contactos salvo los Persistent. Las ofertas pendientes de Patrones no Persistent también se pierden, incluidas las «Any time.».

### 3.3 Cobro (respuestas del usuario, pp.83 y 120)

- **«+3 credits and roll twice»:** Danger Pay = 3. Además, al cobrar tras la batalla (Get Paid, p.120), en vez de 1D6 se tiran dos dados y se toma el más alto. Si además es el final de una Quest, se siguen tirando dos dados (no tres).
- **Danger Pay al fallar:** se cobra si el trabajo se **intentó**. El libro no define «intentar»; la app lo lee así (es una **interpretación**, y la tarjeta lo dice):
  - Cuenta como intentado: eliges ese trabajo en «Choose Your Battle» y juegas la batalla, aunque pierdas o huyas.
  - No cuenta: rechazar el trabajo, o que se acabe el Time Frame sin jugarlo (fracaso, pero sin cobro).
- **Demanding:** el Danger Pay solo se cobra si la misión sale bien.
- **Benefits:** solo con éxito, nunca al fallar.

### 3.4 Benefits y Conditions que cambian el flujo

- **Persistent** (Benefit): el Patrón te sigue al viajar. Su oferta sigue disponible en el mundo nuevo y, si llega a contacto, lo hace como Persistent.
- **Demanding** (Condition): Danger Pay solo con éxito (§3.3).
- **Vengeful** (Condition): si la misión falla, el Patrón se convierte en Rival (§3.2).
- **One-time Contract** (Condition): tras un éxito, no pasa a contactos.

## 4. Modelo de datos

Las ofertas salen de `Patron` y pasan a una lista propia en la hoja. `Patron` vuelve a ser solo un **contacto**.

```ts
interface JobOffer {
  id: string
  /** Contacto que la ofrece; sin él, es un Patrón nuevo (aún no es contacto). */
  patronId?: string
  /** Tipo del Patrón (de la tabla Patron, o el del contacto). */
  patronType: string
  patronName?: string
  /** Mundo donde se ofreció. */
  worldId: string
  offeredTurn: number
  /** Último turno para completarlo; sin valor = "Any time.". */
  deadlineTurn?: number
  dangerPay: number
  /** «+3 credits and roll twice»: Get Paid tira 2 dados y se queda el mejor. */
  payRollTwice?: boolean
  benefits?: string
  hazards?: string
  conditions?: string
  status: 'offered' | 'accepted' | 'rejected' | 'done' | 'failed' | 'expired'
  /** Se jugó su batalla (para el Danger Pay al fallar). */
  attempted?: boolean
}

interface CampaignSheet {
  // …lo de ahora, más:
  jobs: JobOffer[]
}

interface Patron {
  // …sin `job`, y además:
  /** Benefit del primer trabajo; se repite en los siguientes (p.83). */
  benefit?: string
}
```

- Las ofertas cerradas (`rejected`, `done`, `failed`, `expired`) se quedan como historial: el diario las cita y la tarjeta solo enseña las del turno.
- **Migración** (siguiente `schemaVersion`, en Dexie y en las copias, con la misma función pura): cada `Patron.job` pasa a `jobs` con `patronId` = ese Patrón, `status: 'offered'`, `offeredTurn = deadlineTurn − timeTurns + 1` (como mínimo 1) y `worldId` = el del Patrón. Se borran `Patron.job` y `timeTurns`. Además, los Patrones «Por determinar» sin trabajo que creó la parte B se convierten en ofertas sin `patronId` del turno actual. Test con copias de la versión anterior en `src/db/fixtures/`.
- `localPatrons` sigue contando solo contactos (el +1 por Patrón conocido de Find a Patron no cuenta ofertas).

## 5. Flujo

### 5.1 Find a Patron (`world.tasks.find-patron`) — corrige la parte B

- Con éxito ya **no** crea Patrones. Crea ofertas `offered` en el mundo actual: una con 5, dos con 6+.
- Con 6+ y algún contacto local: una oferta va a un contacto al azar. El check propone uno («Tirar por mí» o elección del jugador, porque la aleatoriedad entra como `Rng`) y la otra oferta es nueva. Sin contactos, las dos son nuevas.
- La oferta de un contacto ya tiene tipo (y Benefit fijo si lo tenía). Las nuevas empiezan con `patronType` «Por determinar».

### 5.2 "Generar cada oferta de Patrón" (`world.jobs.roll`)

Un panel de paso con la oferta que se está generando, que el jugador elige (por defecto, la primera incompleta). Cada tabla escribe en esa oferta mediante efectos de paso en `stepEffects`, con vista previa y deshacer:

1. **Patron** (solo ofertas nuevas): `patronType` = fila. Sustituye al `patronType` actual, que hoy escribe en contactos.
2. **Danger Pay:** el +1 de Corporation viene propuesto y se puede desactivar (F2.7). «+N credit(s)» pone `dangerPay = N`. «+3 credits and roll twice» pone `dangerPay = 3` y `payRollTwice = true`.
3. **Time Frame:** el +1 de Secretive Group viene propuesto. Con T = turno actual:
   - «This campaign turn.» → `deadlineTurn = T`
   - «This or the next campaign turn.» → `T + 1`
   - «This or the following 2 campaign turns.» → `T + 2`
   - «Any time.» → sin `deadlineTurn`
4. **Benefits, Hazards, Conditions:** para cada una, un D10 contra su umbral (§3.1), que la app calcula según `patronType`. Si se alcanza, se abre la subtabla y la fila se copia al campo. Si el contacto ya tiene `benefit`, se usa ese en vez de tirar; si aún no lo tenía, el Benefit tirado se guarda ya en el contacto (`fixBenefitOps`).

### 5.3 "Aceptar o rechazar el trabajo" (`world.jobs.accept`)

- Una fila por oferta `offered`, con los botones **Aceptar** y **Rechazar**.
- Aceptar: `accepted`. Si había otra oferta del turno, pasa a `rejected` («elige uno de los trabajos»).
- Rechazar: `rejected`. Si era de un contacto, el contacto se queda; si era nueva, el Patrón desaparece con ella.
- Un trabajo aceptado deja deducido el flag `patron-job` cuando se elige la batalla de Patrón.

### 5.4 Batalla y post-batalla

- Al registrar la batalla de un trabajo aceptado (resultado de v3 o flags del turno), queda `attempted = true` y el trabajo pasa a `done` si se gana y a `failed` si no.
- **Get Paid** (`get-paid`):
  - Danger Pay del trabajo de esta batalla, no del primero que encuentre. Con Demanding, solo si `done`.
  - Con `payRollTwice`, el dado pasa a «2D6, el más alto». Con final de Quest se mantienen los dos dados y el +1 de Quest.
  - Con `done` y Benefit, nota de que se cobra (el efecto se aplica a mano).
  - Panel «Qué se cobra del trabajo» en «4. Cobrar», con la tarjeta del trabajo (todos los términos y su texto de la tabla): Danger Pay (o por qué no se cobra), y el Benefit si el trabajo salió bien. Connections: botón «+1 Rumor». Fringe Benefit y Company Store: abren la tabla Loot o Trade en el mismo paso (con «Tirar por mí»). Health Insurance: recordatorio.
- **Resolve Rival Status** (`rival-status`): opción Hot Job (marcada si el trabajo la tiene) → nuevo Rival con 1-2 en vez de 1.
- **«2. Patrones»** (`post.patrons`), un panel con el resultado:
  - `done` + Patrón nuevo + sin One-time Contract → se ofrece «Añadir a contactos en este mundo» (con `persistent` si el Benefit es Persistent, y `benefit` guardado).
  - Contacto → sigue; se guarda `benefit` si aún no lo tenía, se cumpla o no.
  - `failed` + Vengeful → «Se convierte en Rival» (`addRival` en el mundo actual, con tipo «Por determinar» y el nombre del Patrón en notas).
- **Plazo vencido:** al empezar un turno nuevo, una oferta `accepted` u `offered` con `deadlineTurn < turno` pasa a `expired`, sin cobro. Si estaba aceptada, cuenta como fracaso: con Vengeful, el mismo «Se convierte en Rival».

### 5.5 Viaje

- La tarjeta «Mundo de destino» ya se lleva los contactos Persistent. También se llevan sus ofertas abiertas (`worldId` nuevo).
- Las ofertas abiertas de Patrones no Persistent pasan a `expired` al viajar, incluidas las «Any time.».

### 5.6 Visibilidad

- Tarjeta «Mundo actual»: contactos locales (sin trabajo) y, aparte, **Ofertas de este turno**: Patrón (nuevo o contacto), Danger Pay («+3, paga con 2 dados»), plazo («Sin plazo» para Any time), Benefits, Hazards, Conditions y estado.
- Avisos (F2.17): solo de trabajos `accepted` que vencen este turno.
- Contactos: sin editor de trabajo. Las ofertas se editan en la tarjeta o en un apartado «Ofertas» de la misma pestaña. Cada Patrón muestra sus trabajos (turno, estado y términos con su texto); el historial de ofertas cerradas muestra todos los términos.
- Batalla (preparación, rondas y cierre) y «2. Patrones»: tarjeta con los términos del trabajo de la batalla.
- Contactos también muestra, en cada Rival, las batallas contra él (`Battle.rivalId`, elegido en la preparación de la misión de Rival) y una tarjeta «Misiones de oportunidad» con sus batallas.

## 6. Diario

Cada paso es una confirmación con su parche. Ejemplos: «Oferta nueva (Find a Patron)», «Oferta: Corporation», «Corporation: Danger Pay 3, paga con 2 dados», «Corporation: plazo hasta el turno 5», «Corporation: Conditions → Vengeful», «Trabajo aceptado: Corporation», «Corporation pasa a contactos», «Corporation (Vengeful) se convierte en Rival», «Oferta caducada: Corporation».

## 7. Tests

- Motor:
  - Find a Patron: 5, 6+ sin contactos y 6+ con contactos (una oferta de contacto con `Rng` de prueba); no añade contactos.
  - Efectos de paso: cada tabla → campo de la oferta; umbrales por tipo de Patrón; plazo por fila de Time Frame.
  - Get Paid: con `payRollTwice` (más final de Quest) y con Demanding al fallar.
  - Estado del Patrón: éxito nuevo, éxito con One-time Contract, fallo con Vengeful, contacto que rechaza.
  - Caducidad al cambiar de turno y al viajar; Persistent conserva su oferta.
  - Migración, incluidos los «Por determinar» de la parte B.
- Interfaz: el flujo completo en `automation.test.tsx` (Find a Patron 6 con un contacto → generar la oferta nueva → aceptar → batalla ganada → cobro → «Añadir a contactos»).

## 8. Criterios de aceptación

- [ ] Recibir una oferta no añade a nadie a Contactos; solo un éxito (sin One-time Contract) lo hace.
- [ ] Un trabajo se completa sin escribir a mano ningún campo que salga de una tirada.
- [ ] Time Frame fija el plazo y «Any time.» se ve como «Sin plazo».
- [ ] Solo un trabajo aceptado a la vez; Get Paid cobra su Danger Pay, con 2 dados si toca y sin Danger Pay al fallar con Demanding.
- [ ] Un trabajo aceptado que vence sin jugarse pasa a caducado, sin cobro, y con Vengeful crea un Rival.
- [ ] Al viajar solo siguen los contactos y ofertas Persistent.
- [ ] Las copias de la versión anterior se importan bien.

## 9. Decisiones de lectura

Lo que el libro no fija y la app decide (se muestra como nota donde aplica):

1. **«Intentar» la misión** = jugar su batalla con cualquier resultado (§3.3).
2. **Plazo vencido de un trabajo aceptado + Vengeful** → Rival. Se aplica porque el plazo vencido «cuenta como fracaso» (p.83).
3. **Tipo del Rival que sale de un Patrón Vengeful:** «Por determinar»; el jugador lo anota.
4. **Contacto al azar con 6+:** la app propone uno con `Rng` y el jugador puede cambiarlo.
