import { useEffect, useSyncExternalStore } from 'react'
import { ACCENTS, type ConcreteTheme, useAppearance, useSettings } from '@/stores/settings'

const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null

function subscribe(cb: () => void) {
  media?.addEventListener('change', cb)
  return () => media?.removeEventListener('change', cb)
}

export function useSystemDark() {
  return useSyncExternalStore(subscribe, () => !!media?.matches, () => false)
}

/** The concrete theme in effect ('system' resolved). */
export function useResolvedTheme(): ConcreteTheme {
  const theme = useAppearance().theme
  const systemDark = useSystemDark()
  if (theme === 'system') return systemDark ? 'dark' : 'light'
  return theme
}

/** Paper/ink for the theme in effect, including user customisations. */
export function useThemeColors() {
  const resolved = useResolvedTheme()
  const colors = useAppearance().colors[resolved]
  return { name: resolved, ...colors }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const resolved = useResolvedTheme()
  const { paper, ink } = useThemeColors()
  const accent = useSettings((s) => s.accent)

  useEffect(() => {
    const root = document.documentElement
    root.classList.remove('light', 'dark', 'sepia')
    root.classList.add(resolved)
    root.style.colorScheme = resolved === 'dark' ? 'dark' : 'light'
    root.style.setProperty('--paper', paper)
    root.style.setProperty('--ink', ink)
    root.style.setProperty('--ink-muted', `color-mix(in oklch, ${ink} 55%, ${paper})`)
    root.style.setProperty(
      '--desk',
      resolved === 'dark' ? `color-mix(in oklch, ${paper} 62%, black)` : `color-mix(in oklch, ${paper} 90%, #8a8a90)`,
    )
    const a = ACCENTS[accent]
    root.style.setProperty('--primary', resolved === 'dark' ? a.dark : a.light)
    root.style.setProperty('--ring', resolved === 'dark' ? a.dark : a.light)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', paper)
  }, [resolved, paper, ink, accent])

  return <>{children}</>
}
