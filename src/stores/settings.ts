import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import { useShallow } from 'zustand/react/shallow'

export type ThemeName = 'light' | 'sepia' | 'dark' | 'system'
export type ConcreteTheme = 'light' | 'sepia' | 'dark'
export type FlipStyle = 'curl' | 'slide' | 'none'
export type BuiltInFont =
  | 'literata'
  | 'source-serif'
  | 'lora'
  | 'eb-garamond'
  | 'merriweather'
  | 'georgia'
  | 'inter'
  | 'sans'
  | 'geist-mono'
  | 'atkinson'
  | 'opendyslexic'
  | 'publisher'
/** built-in font key, or `custom:<id>` for an uploaded font */
export type FontChoice = BuiltInFont | `custom:${string}`
export type LayoutMode = 'auto' | 'single' | 'spread'
export type Accent = 'blue' | 'violet' | 'green' | 'amber' | 'rose' | 'slate'

export interface ThemeColors {
  paper: string
  ink: string
}

/** Everything that changes how a page looks — what presets capture. */
export interface Appearance {
  theme: ThemeName
  /** per-theme paper / text colours (user editable) */
  colors: Record<ConcreteTheme, ThemeColors>
  font: FontChoice
  fontSize: number // px
  fontWeight: number // 300..700
  lineHeight: number
  letterSpacing: number // em
  wordSpacing: number // em
  /** null = keep the publisher's spacing */
  paragraphSpacing: number | null // em
  paragraphIndent: number | null // em
  /** side margin as a fraction of the page width */
  margin: number
  justify: boolean
  hyphenate: boolean
  /** ignore the book's own colours/fonts as much as possible */
  overridePublisher: boolean
  flipStyle: FlipStyle
  flipSpeed: number // ms
  layout: LayoutMode
  pdfRecolor: boolean
  nightLight: number
  brightness: number
  /** bold the start of each word to guide the eye */
  bionic: boolean
  /** dim everything except a band of lines around the pointer */
  lineFocus: boolean
  lineFocusLines: number
  autoTurnSeconds: number
}

export interface Preset {
  id: string
  name: string
  builtIn?: boolean
  appearance: Partial<Appearance>
}

export interface Settings extends Appearance {
  accent: Accent
  librarySort: 'recent' | 'title' | 'author' | 'added' | 'series' | 'rating'
  libraryView: 'grid' | 'list'
  coverSize: number // px min width of grid covers
  presets: Preset[]
  activePreset: string | null
  /** per-book appearance overrides, keyed by book id */
  bookOverrides: Record<string, Partial<Appearance>>
  /** where edits from the appearance panel go while a book is open */
  scope: 'global' | 'book'
  /** the book currently open in the reader (not persisted) */
  currentBook: string | null
  translateTo: string
  yearlyGoal: number
  dailyGoalMinutes: number
  saveLookups: boolean
  catalogs: { id: string; name: string; url: string }[]
}

interface SettingsStore extends Settings {
  set: (patch: Partial<Settings>) => void
  setColors: (theme: ConcreteTheme, colors: Partial<ThemeColors>) => void
  resetColors: (theme: ConcreteTheme) => void
  applyPreset: (id: string) => void
  savePreset: (name: string) => void
  deletePreset: (id: string) => void
  resetAppearance: () => void
  clearBookOverrides: (bookId: string) => void
}

export const DEFAULT_COLORS: Record<ConcreteTheme, ThemeColors> = {
  light: { paper: '#ffffff', ink: '#1f1f1f' },
  sepia: { paper: '#f7efdc', ink: '#4a3b2a' },
  dark: { paper: '#1b1b1d', ink: '#dedede' },
}

export const DEFAULT_APPEARANCE: Appearance = {
  theme: 'system',
  colors: DEFAULT_COLORS,
  font: 'literata',
  fontSize: 19,
  fontWeight: 400,
  lineHeight: 1.6,
  letterSpacing: 0,
  wordSpacing: 0,
  paragraphSpacing: null,
  paragraphIndent: null,
  margin: 0.075,
  justify: true,
  hyphenate: true,
  overridePublisher: true,
  flipStyle: 'curl',
  flipSpeed: 650,
  layout: 'auto',
  pdfRecolor: true,
  nightLight: 0,
  brightness: 1,
  bionic: false,
  lineFocus: false,
  lineFocusLines: 3,
  autoTurnSeconds: 30,
}

export const BUILT_IN_PRESETS: Preset[] = [
  { id: 'default', name: 'Default', builtIn: true, appearance: {} },
  {
    id: 'classic',
    name: 'Classic print',
    builtIn: true,
    appearance: { font: 'eb-garamond', fontSize: 21, lineHeight: 1.45, paragraphSpacing: 0, paragraphIndent: 1.5, justify: true, hyphenate: true, margin: 0.09 },
  },
  {
    id: 'comfort',
    name: 'Comfort',
    builtIn: true,
    appearance: { font: 'source-serif', fontSize: 22, lineHeight: 1.8, paragraphSpacing: 0.9, paragraphIndent: 0, justify: false, hyphenate: false, margin: 0.08 },
  },
  {
    id: 'compact',
    name: 'Compact',
    builtIn: true,
    appearance: { font: 'inter', fontSize: 16, lineHeight: 1.45, paragraphSpacing: 0.5, margin: 0.045, letterSpacing: -0.005 },
  },
  {
    id: 'night-owl',
    name: 'Night owl',
    builtIn: true,
    appearance: {
      theme: 'dark',
      colors: { ...DEFAULT_COLORS, dark: { paper: '#000000', ink: '#c9bfae' } },
      font: 'literata',
      fontWeight: 380,
      nightLight: 0.18,
      brightness: 0.85,
    },
  },
  {
    id: 'dyslexia',
    name: 'Dyslexia friendly',
    builtIn: true,
    appearance: {
      font: 'opendyslexic',
      fontSize: 19,
      lineHeight: 1.9,
      letterSpacing: 0.04,
      wordSpacing: 0.16,
      paragraphSpacing: 1.2,
      paragraphIndent: 0,
      justify: false,
      hyphenate: false,
      theme: 'sepia',
    },
  },
  {
    id: 'large',
    name: 'Large print',
    builtIn: true,
    appearance: { font: 'atkinson', fontSize: 27, fontWeight: 450, lineHeight: 1.65, justify: false, hyphenate: false, margin: 0.06 },
  },
]

const APPEARANCE_KEYS = Object.keys(DEFAULT_APPEARANCE) as (keyof Appearance)[]

/**
 * True when the current appearance is what applying `preset` would produce
 * (theme and colours only count if the preset sets them).
 */
export function presetMatches(preset: Preset, eff: Appearance): boolean {
  const target = { ...DEFAULT_APPEARANCE, ...preset.appearance } as Appearance
  for (const k of APPEARANCE_KEYS) {
    if ((k === 'theme' || k === 'colors') && !(k in preset.appearance)) continue
    const a = JSON.stringify(target[k])
    const b = JSON.stringify(eff[k])
    if (a !== b) {
      // tolerate float noise from sliders
      if (typeof target[k] === 'number' && Math.abs((target[k] as number) - (eff[k] as number)) < 1e-6) continue
      return false
    }
  }
  return true
}

/** Global appearance merged with the open book's overrides. */
export function effectiveAppearance(s: Settings): Appearance {
  const base = pickAppearance(s)
  const o = s.currentBook ? s.bookOverrides[s.currentBook] : undefined
  return o ? { ...base, ...structuredClone(o) } : base
}

export function pickAppearance(s: Settings): Appearance {
  const out = {} as Record<string, unknown>
  for (const k of APPEARANCE_KEYS) out[k] = structuredClone(s[k])
  return out as unknown as Appearance
}

/** localStorage writes are batched so dragging a slider doesn't serialise settings every frame. */
const lazyStorage: StateStorage = (() => {
  const queue = new Map<string, string>()
  let timer = 0
  const flush = () => {
    window.clearTimeout(timer)
    timer = 0
    for (const [k, v] of queue) localStorage.setItem(k, v)
    queue.clear()
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush())
  }
  return {
    getItem: (k) => queue.get(k) ?? localStorage.getItem(k),
    setItem: (k, v) => {
      queue.set(k, v)
      if (!timer) timer = window.setTimeout(flush, 400)
    },
    removeItem: (k) => {
      queue.delete(k)
      localStorage.removeItem(k)
    },
  }
})()

export const useSettings = create<SettingsStore>()(
  persist(
    (set, get) => {
      /** routes appearance edits to the open book when the panel is in "this book" scope */
      const write = (patch: Partial<Settings>, preset: string | null = null) => {
        const s = get()
        const appearance: Partial<Appearance> = {}
        const rest: Partial<Settings> = {}
        for (const [k, v] of Object.entries(patch)) {
          if ((APPEARANCE_KEYS as string[]).includes(k)) (appearance as Record<string, unknown>)[k] = v
          else (rest as Record<string, unknown>)[k] = v
        }
        if (s.scope === 'book' && s.currentBook && Object.keys(appearance).length) {
          const id = s.currentBook
          set({
            ...rest,
            bookOverrides: { ...s.bookOverrides, [id]: { ...s.bookOverrides[id], ...appearance } },
          })
        } else {
          set({ ...rest, ...appearance, ...(Object.keys(appearance).length ? { activePreset: preset } : {}) })
        }
      }
      return {
        ...DEFAULT_APPEARANCE,
        accent: 'blue',
        librarySort: 'recent',
        libraryView: 'grid',
        coverSize: 148,
        presets: [],
        activePreset: 'default',
        bookOverrides: {},
        scope: 'global',
        currentBook: null,
        translateTo: 'es',
        yearlyGoal: 12,
        dailyGoalMinutes: 20,
        saveLookups: true,
        catalogs: [{ id: 'gutenberg', name: 'Project Gutenberg', url: 'https://www.gutenberg.org/ebooks/search.opds/' }],
        set: (patch) => write(patch, 'activePreset' in patch ? (patch.activePreset ?? null) : null),
        setColors: (theme, colors) => {
          const eff = effectiveAppearance(get())
          write({ colors: { ...eff.colors, [theme]: { ...eff.colors[theme], ...colors } } })
        },
        resetColors: (theme) => {
          const eff = effectiveAppearance(get())
          write({ colors: { ...eff.colors, [theme]: DEFAULT_COLORS[theme] } })
        },
        applyPreset: (id) => {
          const s = get()
          const preset = [...BUILT_IN_PRESETS, ...s.presets].find((p) => p.id === id)
          if (!preset) return
          const eff = effectiveAppearance(s)
          // keep the current theme and colours unless the preset sets them
          const next: Appearance = {
            ...DEFAULT_APPEARANCE,
            colors: eff.colors,
            ...structuredClone(preset.appearance),
            theme: preset.appearance.theme ?? eff.theme,
          }
          write(next, id)
        },
        savePreset: (name) => {
          const id = crypto.randomUUID()
          set((s) => ({ presets: [...s.presets, { id, name, appearance: effectiveAppearance(s) }], activePreset: id }))
        },
        deletePreset: (id) =>
          set((s) => ({ presets: s.presets.filter((p) => p.id !== id), activePreset: s.activePreset === id ? null : s.activePreset })),
        resetAppearance: () => {
          const s = get()
          if (s.scope === 'book' && s.currentBook) get().clearBookOverrides(s.currentBook)
          else set({ ...DEFAULT_APPEARANCE, activePreset: 'default' })
        },
        clearBookOverrides: (bookId) =>
          set((s) => {
            const next = { ...s.bookOverrides }
            delete next[bookId]
            return { bookOverrides: next }
          }),
      }
    },
    {
      name: 'folio-settings',
      version: 2,
      storage: createJSONStorage(() => lazyStorage),
      partialize: (s) => {
        const { currentBook: _c, scope: _s, ...rest } = s
        void _c
        void _s
        return rest as unknown as SettingsStore
      },
      migrate: (old: unknown, version) => {
        const o = (old ?? {}) as Record<string, unknown>
        if (version < 2) {
          const margins = { narrow: 0.045, normal: 0.075, wide: 0.11 } as Record<string, number>
          o.margin = margins[o.margins as string] ?? DEFAULT_APPEARANCE.margin
          delete o.margins
        }
        return { ...DEFAULT_APPEARANCE, ...o } as unknown as SettingsStore
      },
    },
  ),
)

/**
 * Settings with the open book's overrides applied — what the reader and panel display.
 * Re-renders only when one of the effective values changes.
 */
export function useAppearance(): Settings & Appearance {
  return useSettings(
    useShallow((s) => {
      const o = s.currentBook ? s.bookOverrides[s.currentBook] : undefined
      return o ? ({ ...s, ...o } as SettingsStore) : s
    }),
  )
}

export const customFontFamily = (id: string) => `FolioCustom-${id}`

export function fontStack(choice: FontChoice): string {
  if (choice.startsWith('custom:')) return `'${customFontFamily(choice.slice(7))}', Georgia, serif`
  return FONT_STACKS[choice as BuiltInFont] ?? FONT_STACKS.literata
}

export const FONT_STACKS: Record<BuiltInFont, string> = {
  literata: "'Literata Variable', Georgia, serif",
  'source-serif': "'Source Serif 4 Variable', Georgia, serif",
  lora: "'Lora Variable', Georgia, serif",
  'eb-garamond': "'EB Garamond Variable', Garamond, Georgia, serif",
  merriweather: "'Merriweather Variable', Georgia, serif",
  georgia: "Georgia, 'Times New Roman', serif",
  inter: "'Inter Variable', system-ui, sans-serif",
  sans: "'Geist Variable', system-ui, -apple-system, sans-serif",
  'geist-mono': "'Geist Mono Variable', ui-monospace, Menlo, monospace",
  atkinson: "'Atkinson Hyperlegible Next Variable', system-ui, sans-serif",
  opendyslexic: "'OpenDyslexic', 'Comic Sans MS', sans-serif",
  publisher: 'inherit',
}

export const FONT_LABELS: Record<BuiltInFont, string> = {
  literata: 'Literata',
  'source-serif': 'Source Serif',
  lora: 'Lora',
  'eb-garamond': 'Garamond',
  merriweather: 'Merriweather',
  georgia: 'Georgia',
  inter: 'Inter',
  sans: 'Geist',
  'geist-mono': 'Geist Mono',
  atkinson: 'Atkinson',
  opendyslexic: 'OpenDyslexic',
  publisher: 'Publisher',
}

export const ACCENTS: Record<Accent, { light: string; dark: string; label: string }> = {
  blue: { light: 'oklch(0.53 0.17 258)', dark: 'oklch(0.74 0.12 258)', label: 'Blue' },
  violet: { light: 'oklch(0.52 0.2 292)', dark: 'oklch(0.75 0.13 292)', label: 'Violet' },
  green: { light: 'oklch(0.52 0.13 155)', dark: 'oklch(0.76 0.13 155)', label: 'Green' },
  amber: { light: 'oklch(0.6 0.15 60)', dark: 'oklch(0.8 0.13 70)', label: 'Amber' },
  rose: { light: 'oklch(0.56 0.19 10)', dark: 'oklch(0.75 0.14 10)', label: 'Rose' },
  slate: { light: 'oklch(0.35 0.02 260)', dark: 'oklch(0.86 0.01 260)', label: 'Graphite' },
}
