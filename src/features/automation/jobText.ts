/** Texto de los términos de un trabajo de Patrón, tal como está en sus tablas (pp.83-84). */
import { getTable } from '../../content'
import { CATEGORY_TABLES, type JobCategory } from '../../engine/jobs'

/** Texto de un término (fila de Benefits, Hazards o Conditions), si la tabla lo tiene. */
export function termDetail(category: JobCategory, name: string): string | undefined {
  const key = name.trim().toLowerCase()
  return getTable(CATEGORY_TABLES[category])?.rows.find((r) => r.result.toLowerCase() === key)?.detail
}
