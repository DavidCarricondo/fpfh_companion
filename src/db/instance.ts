import { FpcDb } from './db'

let db: FpcDb | undefined

/** Conexión de la app (una por pestaña). */
export function getDb(): FpcDb {
  return (db ??= new FpcDb())
}
