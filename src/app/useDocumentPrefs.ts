import { useEffect } from 'react'
import { useUiStore } from '../store/ui'

const THEME_COLOR = { dark: '#0f172a', light: '#f8fafc' } as const

/** Refleja tema y tamaño de letra en <html> (los usa index.css). */
export function useDocumentPrefs(): void {
  const theme = useUiStore((s) => s.theme)
  const fontSize = useUiStore((s) => s.fontSize)
  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    root.dataset.font = fontSize
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme])
  }, [theme, fontSize])
}
