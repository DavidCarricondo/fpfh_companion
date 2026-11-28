/**
 * ULID (spec §5.3): 26 caracteres Crockford base32, ordenables por tiempo. Monótono dentro del
 * mismo milisegundo, así que el orden por id es el orden en que se crearon las entradas del diario.
 */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const TIME_LEN = 10
const RANDOM_LEN = 16

export interface UlidSources {
  now(): number
  /** 16 valores en [0, 32). */
  random(): number[]
}

const defaultSources: UlidSources = {
  now: () => Date.now(),
  random: () => Array.from(crypto.getRandomValues(new Uint8Array(RANDOM_LEN)), (b) => b & 31),
}

function encodeTime(ms: number): string {
  let out = ''
  for (let i = 0; i < TIME_LEN; i++) {
    out = ALPHABET[ms % 32]! + out
    ms = Math.floor(ms / 32)
  }
  return out
}

/** Suma 1 al bloque aleatorio (base 32). */
function increment(digits: number[]): number[] {
  const out = [...digits]
  for (let i = out.length - 1; i >= 0; i--) {
    if (out[i]! < 31) {
      out[i]!++
      return out
    }
    out[i] = 0
  }
  throw new Error('ULID: desbordamiento del bloque aleatorio en el mismo milisegundo')
}

export function createUlid(sources: UlidSources = defaultSources): () => string {
  let lastTime = -1
  let lastRandom: number[] = []
  return () => {
    const now = sources.now()
    if (now <= lastTime) {
      lastRandom = increment(lastRandom)
    } else {
      lastTime = now
      lastRandom = sources.random()
    }
    return encodeTime(lastTime) + lastRandom.map((d) => ALPHABET[d]).join('')
  }
}

export const ulid = createUlid()
