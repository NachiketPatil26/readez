import { CheckIcon, PipetteIcon, SunMoonIcon, MinusIcon, MoonStarIcon, PlusIcon, RotateCcwIcon, SaveIcon, SunDimIcon, UploadIcon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { useState } from 'react'
import { useResolvedTheme } from '@/components/theme-provider'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { lightnessOf, withLightness } from '@/lib/color'
import { addCustomFont, FONT_ACCEPT, removeCustomFont, useCustomFonts } from '@/lib/fonts'
import { StorageSection } from '@/components/StorageSection'
import { cn } from '@/lib/utils'
import {
  ACCENTS,
  type Accent,
  type BuiltInFont,
  BUILT_IN_PRESETS,
  type ConcreteTheme,
  FONT_LABELS,
  FONT_STACKS,
  fontStack,
  presetMatches,
  type ThemeName,
  useAppearance,
  useSettings,
} from '@/stores/settings'

export type PanelKind = 'reflow' | 'pdf' | 'fixed' | 'app'

/** page-turn speed shown as a multiplier of the default duration */
const BASE_FLIP_MS = 650
const SPEEDS = [0.5, 1, 1.5, 2, 3, 4]

/** Lightness ranges for the "page darkness" / "text contrast" sliders per theme. */
/* Dark paper below ~0.1 lightness all looks black on screens, so the visible range starts there
   and the last step of the slider jumps to true black (OLED). */
const PAPER_RANGE: Record<ConcreteTheme, [number, number]> = { light: [0.84, 1], sepia: [0.76, 0.97], dark: [0.1, 0.42] }
const INK_RANGE: Record<ConcreteTheme, [number, number]> = { light: [0.05, 0.55], sepia: [0.12, 0.55], dark: [0.55, 1] }

const PAPER_SWATCHES: Record<ConcreteTheme, string[]> = {
  light: ['#ffffff', '#fbfaf7', '#f5f5f2', '#eef2f6', '#f3f7f1'],
  sepia: ['#f7efdc', '#f4e4c1', '#efe2cf', '#e8dcc5', '#f1e7d0'],
  dark: ['#000000', '#121212', '#1b1b1d', '#1e2228', '#24201b'],
}
const INK_SWATCHES: Record<ConcreteTheme, string[]> = {
  light: ['#000000', '#1f1f1f', '#333333', '#2b3440', '#3a2f25'],
  sepia: ['#4a3b2a', '#3b2f22', '#5b4636', '#2f2a24', '#4d3a2e'],
  dark: ['#ffffff', '#dedede', '#b8b8b8', '#c9bfae', '#a8c7a0'],
}

function Row({ label, value, children }: { label: string; value?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <Label className="text-[0.8rem] font-normal text-muted-foreground">{label}</Label>
        {value && <span className="text-xs text-muted-foreground tabular-nums">{value}</span>}
      </div>
      {children}
    </div>
  )
}

function SwitchRow({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4">
      <span className="flex flex-col">
        <span className="text-[0.8rem]">{label}</span>
        {hint && <span className="text-[0.7rem] text-muted-foreground">{hint}</span>}
      </span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  )
}

function ColorChoice({ value, options, onChange, label }: { value: string; options: string[]; onChange(v: string): void; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      {options.map((c) => (
        <button
          key={c}
          onClick={() => onChange(c)}
          className={cn(
            'size-7 rounded-full border shadow-sm transition-transform hover:scale-110',
            value.toLowerCase() === c && 'ring-2 ring-primary ring-offset-2 ring-offset-popover',
          )}
          style={{ background: c }}
          aria-label={`${label} ${c}`}
        />
      ))}
      {/* custom colour: shows the chosen colour when it isn't one of the swatches */}
      <label
        className={cn(
          'group/pick relative ml-1 grid size-7 cursor-pointer place-items-center rounded-full border border-dashed border-muted-foreground/40 text-muted-foreground transition-colors hover:border-primary hover:text-primary',
          !options.includes(value.toLowerCase()) && 'border-solid ring-2 ring-primary ring-offset-2 ring-offset-popover',
        )}
        style={!options.includes(value.toLowerCase()) ? { background: value } : undefined}
        title={`Custom ${label.toLowerCase()}`}
      >
        {options.includes(value.toLowerCase()) && (
          <>
            <PlusIcon className="size-3.5 group-hover/pick:hidden" />
            <PipetteIcon className="hidden size-3.5 group-hover/pick:block" />
          </>
        )}
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="sr-only" aria-label={`Custom ${label}`} />
      </label>
    </div>
  )
}

function Stepper({ value, min, max, step, onChange, format }: { value: number; min: number; max: number; step: number; onChange(v: number): void; format(v: number): string }) {
  const clamp = (v: number) => Math.min(max, Math.max(min, +v.toFixed(3)))
  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" size="icon-sm" onClick={() => onChange(clamp(value - step))} aria-label="Decrease">
        <MinusIcon />
      </Button>
      <Slider className="flex-1" value={[value]} min={min} max={max} step={step} onValueChange={([v]) => onChange(v)} />
      <Button variant="outline" size="icon-sm" onClick={() => onChange(clamp(value + step))} aria-label="Increase">
        <PlusIcon />
      </Button>
      <span className="w-11 text-right text-xs text-muted-foreground tabular-nums">{format(value)}</span>
    </div>
  )
}

function Presets() {
  const s = { ...useSettings(), ...useAppearance() }
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const all = [...BUILT_IN_PRESETS, ...s.presets]
  const eff = useAppearance()
  // a preset is active when the current look matches it (works per book too)
  const activeId = all.find((p) => p.id === s.activePreset && presetMatches(p, eff))?.id ?? all.find((p) => presetMatches(p, eff))?.id
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <Label className="text-[0.8rem] font-normal text-muted-foreground">Presets</Label>
        <Button variant="ghost" size="xs" className="text-muted-foreground" onClick={() => setNaming((n) => !n)}>
          <SaveIcon /> Save current
        </Button>
      </div>
      {naming && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!name.trim()) return
            s.savePreset(name.trim())
            setName('')
            setNaming(false)
          }}
        >
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Preset name" className="h-8" />
          <Button type="submit" size="sm" disabled={!name.trim()}>
            Save
          </Button>
        </form>
      )}
      <div className="flex flex-wrap gap-1.5">
        {all.map((p) => (
          <span key={p.id} className="group relative">
            <button
              onClick={() => s.applyPreset(p.id)}
              aria-pressed={activeId === p.id}
              className={cn(
                'h-7 rounded-full border px-3 text-xs font-medium transition-colors',
                activeId === p.id
                  ? 'border-primary bg-primary/15 text-primary shadow-[0_0_0_1px_var(--primary)]'
                  : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              {activeId === p.id && <CheckIcon className="mr-1 -ml-0.5 inline size-3" />}
              {p.name}
            </button>
            {!p.builtIn && (
              <button
                onClick={() => s.deletePreset(p.id)}
                className="absolute -top-1.5 -right-1.5 hidden size-4 place-items-center rounded-full bg-foreground text-background group-hover:grid"
                aria-label={`Delete preset ${p.name}`}
              >
                <XIcon className="size-2.5" />
              </button>
            )}
          </span>
        ))}
      </div>
    </div>
  )
}

function ThemeTab({ kind }: { kind: PanelKind }) {
  const s = { ...useSettings(), ...useAppearance() }
  const resolved = useResolvedTheme()
  const colors = s.colors[resolved]
  const [pMin, pMax] = PAPER_RANGE[resolved]
  const [iMin, iMax] = INK_RANGE[resolved]
  const paperL = lightnessOf(colors.paper)
  const inkL = lightnessOf(colors.ink)
  // "darkness" grows as paper lightness falls
  const darkness = paperL < pMin - 0.02 ? 1 : 1 - (Math.min(pMax, Math.max(pMin, paperL)) - pMin) / (pMax - pMin)
  const contrast =
    resolved === 'dark'
      ? (Math.min(iMax, Math.max(iMin, inkL)) - iMin) / (iMax - iMin)
      : 1 - (Math.min(iMax, Math.max(iMin, inkL)) - iMin) / (iMax - iMin)
  const paperFor = (v: number) =>
    resolved === 'dark' && v >= 0.995 ? '#000000' : withLightness(colors.paper, pMax - Math.min(1, v) * (pMax - pMin))

  const swatches: { value: ThemeName; label: string; bg: string; fg: string }[] = [
    { value: 'light', label: 'Light', bg: s.colors.light.paper, fg: s.colors.light.ink },
    { value: 'sepia', label: 'Sepia', bg: s.colors.sepia.paper, fg: s.colors.sepia.ink },
    { value: 'dark', label: 'Dark', bg: s.colors.dark.paper, fg: s.colors.dark.ink },
    { value: 'system', label: 'Auto', bg: 'var(--muted)', fg: 'var(--muted-foreground)' },
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-4 gap-2">
        {swatches.map((t) => (
          <button key={t.value} onClick={() => s.set({ theme: t.value })} className="group flex flex-col items-center gap-1.5" aria-pressed={s.theme === t.value}>
            <span
              className={cn(
                'grid size-11 place-items-center rounded-full border text-sm font-semibold shadow-sm transition-all',
                s.theme === t.value ? 'ring-2 ring-primary ring-offset-2 ring-offset-popover' : 'group-hover:scale-105',
              )}
              style={{ background: t.bg, color: t.fg, fontFamily: FONT_STACKS.literata }}
            >
              {t.value === 'system' ? <SunMoonIcon className="size-5" /> : 'Aa'}
            </span>
            <span className="text-[0.7rem] text-muted-foreground">{t.value === 'system' ? 'Auto (device)' : t.label}</span>
          </button>
        ))}
      </div>

      <Row label={`Page darkness · ${resolved}`} value={resolved === 'dark' && darkness >= 0.995 ? 'Black' : `${Math.round(darkness * 100)}%`}>
        <Slider
          value={[darkness]}
          min={0}
          max={1}
          step={0.005}
          onValueChange={([v]) => s.setColors(resolved, { paper: paperFor(v) })}
          aria-label="Page darkness"
        />
      </Row>
      <Row label="Text contrast" value={`${Math.round(contrast * 100)}%`}>
        <Slider
          value={[contrast]}
          min={0}
          max={1}
          step={0.01}
          onValueChange={([v]) =>
            s.setColors(resolved, { ink: withLightness(colors.ink, resolved === 'dark' ? iMin + v * (iMax - iMin) : iMax - v * (iMax - iMin)) })
          }
          aria-label="Text contrast"
        />
      </Row>
      <Row label="Page colour">
        <ColorChoice label="Page colour" value={colors.paper} options={PAPER_SWATCHES[resolved]} onChange={(paper) => s.setColors(resolved, { paper })} />
      </Row>
      <Row label="Text colour">
        <ColorChoice label="Text colour" value={colors.ink} options={INK_SWATCHES[resolved]} onChange={(ink) => s.setColors(resolved, { ink })} />
      </Row>
      <Button variant="ghost" size="xs" className="self-start text-muted-foreground" onClick={() => s.resetColors(resolved)}>
        <RotateCcwIcon /> Reset {resolved} colours
      </Button>

      {(kind === 'pdf' || kind === 'app') && (
        <SwitchRow
          label="Recolour PDF pages"
          hint="Acrobat-style reading mode for PDFs"
          checked={s.pdfRecolor}
          onChange={(v) => s.set({ pdfRecolor: v })}
        />
      )}

      <Separator />
      <div className="flex items-center gap-3">
        <SunDimIcon className="size-4 shrink-0 text-muted-foreground" />
        <Slider value={[s.brightness]} min={0.4} max={1} step={0.01} onValueChange={([v]) => s.set({ brightness: v })} aria-label="Brightness" />
        <span className="w-9 text-right text-xs text-muted-foreground tabular-nums">{Math.round(s.brightness * 100)}%</span>
      </div>
      <div className="flex items-center gap-3">
        <MoonStarIcon className="size-4 shrink-0 text-muted-foreground" />
        <Slider value={[s.nightLight]} min={0} max={0.5} step={0.01} onValueChange={([v]) => s.set({ nightLight: v })} aria-label="Night light" />
        <span className="w-9 text-right text-xs text-muted-foreground tabular-nums">{s.nightLight ? `${Math.round(s.nightLight * 200)}%` : 'Off'}</span>
      </div>
    </div>
  )
}

function TextTab({ kind }: { kind: PanelKind }) {
  const s = { ...useSettings(), ...useAppearance() }
  const customFonts = useCustomFonts()
  if (kind === 'pdf' || kind === 'fixed') {
    return (
      <p className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">
        Text options apply to reflowable books (EPUB, MOBI, AZW3, FB2, TXT, Markdown, Word). PDFs and comics keep their original
        layout — use Theme to change their colours.
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-4">
      {/* live preview */}
      <div
        className="rounded-lg border p-3"
        style={{
          background: 'var(--paper)',
          color: 'var(--ink)',
          fontFamily: s.font === 'publisher' ? undefined : fontStack(s.font),
          fontSize: Math.min(s.fontSize, 24),
          fontWeight: s.fontWeight,
          lineHeight: s.lineHeight,
          letterSpacing: `${s.letterSpacing}em`,
          wordSpacing: `${s.wordSpacing}em`,
          textAlign: s.justify ? 'justify' : 'start',
          hyphens: s.hyphenate ? 'auto' : 'manual',
          textIndent: `${s.paragraphIndent ?? 0}em`,
        }}
        lang="en"
      >
        It was the best of times, it was the worst of times, it was the age of wisdom, it was the age of foolishness.
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {(Object.keys(FONT_LABELS) as BuiltInFont[]).map((f) => (
          <button
            key={f}
            onClick={() => s.set({ font: f })}
            className={cn(
              'h-9 truncate rounded-md border px-1.5 text-[0.82rem] transition-colors',
              s.font === f ? 'border-primary bg-primary/10 text-primary' : 'hover:bg-muted',
            )}
            style={{ fontFamily: f === 'publisher' ? undefined : FONT_STACKS[f] }}
          >
            {FONT_LABELS[f]}
          </button>
        ))}
        {customFonts.map((f) => (
          <span key={f.id} className="group relative">
            <button
              onClick={() => s.set({ font: `custom:${f.id}` })}
              className={cn(
                'h-9 w-full truncate rounded-md border px-1.5 text-[0.82rem] transition-colors',
                s.font === `custom:${f.id}` ? 'border-primary bg-primary/10 text-primary' : 'hover:bg-muted',
              )}
              style={{ fontFamily: fontStack(`custom:${f.id}`) }}
              title={f.name}
            >
              {f.name}
            </button>
            <button
              onClick={() => {
                if (s.font === `custom:${f.id}`) s.set({ font: 'literata' })
                void removeCustomFont(f.id)
              }}
              className="absolute -top-1.5 -right-1.5 hidden size-4 place-items-center rounded-full bg-foreground text-background group-hover:grid"
              aria-label={`Remove font ${f.name}`}
            >
              <XIcon className="size-2.5" />
            </button>
          </span>
        ))}
        <label className="flex h-9 cursor-pointer items-center justify-center gap-1 rounded-md border border-dashed text-[0.78rem] text-muted-foreground hover:bg-muted hover:text-foreground">
          <UploadIcon className="size-3.5" /> Add font
          <input
            type="file"
            accept={FONT_ACCEPT}
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              try {
                const id = await addCustomFont(file)
                s.set({ font: `custom:${id}` })
                toast.success(`Font “${file.name}” added`)
              } catch {
                toast.error("That file isn't a font this device can read (use TTF, OTF, WOFF or WOFF2).")
              }
            }}
          />
        </label>
      </div>

      <Row label="Size">
        <Stepper value={s.fontSize} min={12} max={40} step={1} onChange={(v) => s.set({ fontSize: Math.round(v) })} format={(v) => `${v}px`} />
      </Row>
      <Row label="Weight">
        <Stepper value={s.fontWeight} min={300} max={700} step={10} onChange={(v) => s.set({ fontWeight: Math.round(v) })} format={(v) => `${v}`} />
      </Row>
      <Row label="Line spacing">
        <Stepper value={s.lineHeight} min={1} max={2.6} step={0.05} onChange={(v) => s.set({ lineHeight: v })} format={(v) => v.toFixed(2)} />
      </Row>
      <Row label="Letter spacing">
        <Stepper value={s.letterSpacing} min={-0.05} max={0.2} step={0.005} onChange={(v) => s.set({ letterSpacing: v })} format={(v) => `${(v * 100).toFixed(1)}%`} />
      </Row>
      <Row label="Word spacing">
        <Stepper value={s.wordSpacing} min={0} max={0.6} step={0.02} onChange={(v) => s.set({ wordSpacing: v })} format={(v) => `${(v * 100).toFixed(0)}%`} />
      </Row>
      <Row label="Paragraph spacing">
        <div className="flex items-center gap-2">
          <Switch checked={s.paragraphSpacing !== null} onCheckedChange={(v) => s.set({ paragraphSpacing: v ? 0.8 : null })} aria-label="Custom paragraph spacing" />
          {s.paragraphSpacing === null ? (
            <span className="text-xs text-muted-foreground">Book default</span>
          ) : (
            <Stepper value={s.paragraphSpacing} min={0} max={2.5} step={0.1} onChange={(v) => s.set({ paragraphSpacing: v })} format={(v) => `${v.toFixed(1)}em`} />
          )}
        </div>
      </Row>
      <Row label="First-line indent">
        <div className="flex items-center gap-2">
          <Switch checked={s.paragraphIndent !== null} onCheckedChange={(v) => s.set({ paragraphIndent: v ? 1.5 : null })} aria-label="Custom indent" />
          {s.paragraphIndent === null ? (
            <span className="text-xs text-muted-foreground">Book default</span>
          ) : (
            <Stepper value={s.paragraphIndent} min={0} max={4} step={0.25} onChange={(v) => s.set({ paragraphIndent: v })} format={(v) => `${v.toFixed(2)}em`} />
          )}
        </div>
      </Row>
      <Separator />
      <SwitchRow label="Justify text" checked={s.justify} onChange={(v) => s.set({ justify: v })} />
      <SwitchRow label="Hyphenation" checked={s.hyphenate} onChange={(v) => s.set({ hyphenate: v })} />
      <SwitchRow
        label="Override publisher styles"
        hint="Use your colours everywhere in the book"
        checked={s.overridePublisher}
        onChange={(v) => s.set({ overridePublisher: v })}
      />
    </div>
  )
}

function PageTab({ kind }: { kind: PanelKind }) {
  const s = { ...useSettings(), ...useAppearance() }
  return (
    <div className="flex flex-col gap-4">
      <Row label="Page turn">
        <ToggleGroup type="single" variant="outline" size="sm" className="w-full" value={s.flipStyle} onValueChange={(v) => v && s.set({ flipStyle: v as typeof s.flipStyle })}>
          <ToggleGroupItem value="curl" className="flex-1">Curl</ToggleGroupItem>
          <ToggleGroupItem value="slide" className="flex-1">Slide</ToggleGroupItem>
          <ToggleGroupItem value="none" className="flex-1">None</ToggleGroupItem>
        </ToggleGroup>
      </Row>
      {s.flipStyle !== 'none' && (
        <Row label="Turn speed">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            className="w-full"
            value={String(SPEEDS.reduce((best, m) => (Math.abs(BASE_FLIP_MS / m - s.flipSpeed) < Math.abs(BASE_FLIP_MS / best - s.flipSpeed) ? m : best), 1))}
            onValueChange={(v) => v && s.set({ flipSpeed: Math.round(BASE_FLIP_MS / Number(v)) })}
          >
            {SPEEDS.map((m) => (
              <ToggleGroupItem key={m} value={String(m)} className="flex-1 tabular-nums">
                {m}×
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Row>
      )}
      <Row label="Pages on screen">
        <ToggleGroup type="single" variant="outline" size="sm" className="w-full" value={s.layout} onValueChange={(v) => v && s.set({ layout: v as typeof s.layout })}>
          <ToggleGroupItem value="auto" className="flex-1">Auto</ToggleGroupItem>
          <ToggleGroupItem value="single" className="flex-1">One</ToggleGroupItem>
          <ToggleGroupItem value="spread" className="flex-1">Two</ToggleGroupItem>
        </ToggleGroup>
      </Row>
      {kind !== 'pdf' && kind !== 'fixed' && (
        <Row label="Side margins" value={`${Math.round(s.margin * 100)}%`}>
          <Slider value={[s.margin]} min={0.02} max={0.16} step={0.005} onValueChange={([v]) => s.set({ margin: v })} aria-label="Margins" />
        </Row>
      )}
    </div>
  )
}

function AppSection() {
  const s = useSettings()
  return (
    <>
      <Row label="Accent colour">
        <div className="flex gap-2">
          {(Object.keys(ACCENTS) as Accent[]).map((a) => (
            <button
              key={a}
              onClick={() => s.set({ accent: a })}
              title={ACCENTS[a].label}
              className={cn('size-7 rounded-full shadow-sm transition-transform hover:scale-110', s.accent === a && 'ring-2 ring-foreground/50 ring-offset-2 ring-offset-popover')}
              style={{ background: ACCENTS[a].light }}
              aria-label={`${ACCENTS[a].label} accent`}
            />
          ))}
        </div>
      </Row>
      <Row label="Library cover size" value={`${s.coverSize}px`}>
        <Slider value={[s.coverSize]} min={96} max={240} step={4} onValueChange={([v]) => s.set({ coverSize: v })} aria-label="Cover size" />
      </Row>
    </>
  )
}

export function DisplaySettings({
  kind,
  pdfView,
  onPdfView,
  bookTitle,
}: {
  kind: PanelKind
  pdfView?: 'flow' | 'pages' | null
  onPdfView?(v: 'flow' | 'pages'): void
  bookTitle?: string
}) {
  const s = useSettings()
  const [tab, setTab] = useState('theme')

  // Library: only app-wide options. Reading appearance is set per book, inside the reader.
  if (kind === 'app') {
    return (
      <div className="-mx-4 flex max-h-[min(80vh,720px)] flex-col gap-4 overflow-y-auto px-4">
        <div>
          <div className="text-sm font-semibold">Customise ReadEz</div>
          <p className="mt-0.5 text-[0.72rem] text-muted-foreground">Reading appearance is set inside each book (Aa button). Presets you save there work in every book.</p>
        </div>
        <AppSection />
        <Separator />
        <StorageSection />
      </div>
    )
  }

  return (
    <div data-panel-root className="flex max-h-[min(78vh,720px)] flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold">
            Appearance
            <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[0.62rem] font-semibold tracking-wide text-primary uppercase">This book</span>
          </div>
          <p className="mt-0.5 truncate text-[0.72rem] text-muted-foreground">
            Changes apply to “{bookTitle ?? 'this book'}”. Save a preset to reuse it.
          </p>
        </div>
        <Button
          variant="ghost"
          size="xs"
          className="shrink-0 text-muted-foreground"
          onClick={() => s.currentBook && s.clearBookOverrides(s.currentBook)}
        >
          <RotateCcwIcon /> Reset
        </Button>
      </div>
      {pdfView && onPdfView && (
        <div className="flex flex-col gap-1.5">
          <ToggleGroup type="single" variant="outline" size="sm" className="w-full" value={pdfView} onValueChange={(v) => v && onPdfView(v as 'flow' | 'pages')}>
            <ToggleGroupItem value="flow" className="flex-1">
              Flowing text
            </ToggleGroupItem>
            <ToggleGroupItem value="pages" className="flex-1">
              Original pages
            </ToggleGroupItem>
          </ToggleGroup>
          <p className="text-[0.7rem] text-muted-foreground">
            {pdfView === 'flow'
              ? 'This PDF is converted to reflowable text, so fonts, spacing and focus modes all work.'
              : 'Exact page layout. Switch to Flowing text to restyle the text.'}
          </p>
        </div>
      )}
      <Presets />
      <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col gap-3">
        <TabsList className="w-full">
          <TabsTrigger value="theme">Theme</TabsTrigger>
          <TabsTrigger value="text">Text</TabsTrigger>
          <TabsTrigger value="page">Page</TabsTrigger>
        </TabsList>
        <div data-panel-scroll className="-mx-4 min-h-0 flex-1 overflow-y-auto px-4 pb-1">
          <TabsContent value="theme">
            <ThemeTab kind={kind} />
          </TabsContent>
          <TabsContent value="text">
            <TextTab kind={kind} />
          </TabsContent>
          <TabsContent value="page">
            <PageTab kind={kind} />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  )
}
