import { CopyIcon, DownloadIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { saveFile } from '@/lib/platform'
import { cn } from '@/lib/utils'

type Style = 'paper' | 'night' | 'sunset' | 'forest'
type Shape = 'square' | 'portrait' | 'story'

const STYLES: Record<Style, { bg: [string, string]; ink: string; muted: string; mark: string; label: string }> = {
  paper: { bg: ['#fbf7ee', '#f1e8d4'], ink: '#2c2418', muted: '#8a7a62', mark: '#c9a86a', label: 'Paper' },
  night: { bg: ['#16161a', '#24242c'], ink: '#ecebe6', muted: '#8f8e99', mark: '#7c8cff', label: 'Night' },
  sunset: { bg: ['#ff9a8b', '#7c3aed'], ink: '#ffffff', muted: 'rgba(255,255,255,.75)', mark: 'rgba(255,255,255,.55)', label: 'Sunset' },
  forest: { bg: ['#1f3b2d', '#0f2419'], ink: '#f0ede4', muted: '#a9bca9', mark: '#d9b36c', label: 'Forest' },
}
const SHAPES: Record<Shape, [number, number]> = { square: [1080, 1080], portrait: [1080, 1350], story: [1080, 1920] }

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line)
      line = w
    } else line = test
  }
  if (line) lines.push(line)
  return lines
}

async function render(canvas: HTMLCanvasElement, opts: { text: string; title: string; author: string; style: Style; shape: Shape }) {
  const [W, H] = SHAPES[opts.shape]
  const st = STYLES[opts.style]
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, W, H)
  g.addColorStop(0, st.bg[0])
  g.addColorStop(1, st.bg[1])
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  await document.fonts.load('48px "Literata Variable"')
  await document.fonts.load('italic 48px "Literata Variable"')
  const pad = 110
  const maxW = W - pad * 2
  // shrink text until it fits
  let size = 64
  let lines: string[] = []
  const quote = opts.text.length > 700 ? `${opts.text.slice(0, 700)}…` : opts.text
  for (; size >= 28; size -= 2) {
    ctx.font = `${size}px "Literata Variable", Georgia, serif`
    lines = wrap(ctx, quote, maxW)
    if (lines.length * size * 1.45 < H - pad * 2 - 260) break
  }
  const lh = size * 1.45
  const blockH = lines.length * lh
  let y = (H - blockH) / 2 - 40
  // big quote mark
  ctx.fillStyle = st.mark
  ctx.font = `bold 200px "Literata Variable", Georgia, serif`
  ctx.fillText('“', pad - 14, y + 40)
  ctx.fillStyle = st.ink
  ctx.font = `${size}px "Literata Variable", Georgia, serif`
  for (const l of lines) {
    y += lh
    ctx.fillText(l, pad, y)
  }
  // attribution
  y += 90
  ctx.fillStyle = st.mark
  ctx.fillRect(pad, y - 26, 64, 4)
  ctx.fillStyle = st.ink
  ctx.font = `600 34px "Geist Variable", system-ui, sans-serif`
  ctx.fillText(opts.title.length > 48 ? `${opts.title.slice(0, 46)}…` : opts.title, pad, y + 30)
  if (opts.author) {
    ctx.fillStyle = st.muted
    ctx.font = `30px "Geist Variable", system-ui, sans-serif`
    ctx.fillText(opts.author, pad, y + 76)
  }
  ctx.fillStyle = st.muted
  ctx.font = `500 24px "Geist Variable", system-ui, sans-serif`
  ctx.textAlign = 'right'
  ctx.fillText('ReadEz', W - pad, H - 70)
  ctx.textAlign = 'left'
}

export function QuoteCardDialog({ open, onClose, text, title, author }: { open: boolean; onClose(): void; text: string; title: string; author: string }) {
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const [style, setStyle] = useState<Style>('paper')
  const [shape, setShape] = useState<Shape>('portrait')
  const [preview, setPreview] = useState<string>()

  useEffect(() => {
    if (!open) return
    canvas.current ??= document.createElement('canvas')
    let alive = true
    void render(canvas.current, { text, title, author, style, shape }).then(() => {
      if (alive) setPreview(canvas.current!.toDataURL('image/png'))
    })
    return () => {
      alive = false
    }
  }, [open, text, title, author, style, shape])

  const blob = () => new Promise<Blob>((r) => canvas.current!.toBlob((b) => r(b!), 'image/png'))

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Quote card</DialogTitle>
        </DialogHeader>
        <div className="grid place-items-center rounded-lg bg-muted p-4">
          {preview && <img src={preview} alt="Quote card preview" className={cn('max-h-[46vh] w-auto rounded-md shadow-lg')} />}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            {(Object.keys(STYLES) as Style[]).map((k) => (
              <button
                key={k}
                onClick={() => setStyle(k)}
                title={STYLES[k].label}
                className={cn('size-8 rounded-full border shadow-sm', style === k && 'ring-2 ring-primary ring-offset-2 ring-offset-background')}
                style={{ background: `linear-gradient(135deg, ${STYLES[k].bg[0]}, ${STYLES[k].bg[1]})` }}
              />
            ))}
          </div>
          <ToggleGroup type="single" variant="outline" size="sm" value={shape} onValueChange={(v) => v && setShape(v as Shape)}>
            <ToggleGroupItem value="square">1:1</ToggleGroupItem>
            <ToggleGroupItem value="portrait">4:5</ToggleGroupItem>
            <ToggleGroupItem value="story">9:16</ToggleGroupItem>
          </ToggleGroup>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob() })])
                toast.success('Image copied')
              } catch {
                toast.error("Couldn't copy the image on this device — use Save instead.")
              }
            }}
          >
            <CopyIcon /> Copy
          </Button>
          <Button
            onClick={async () => {
              const ok = await saveFile(`${title.replace(/[^\w\s-]/g, '').slice(0, 40) || 'quote'}.png`, await blob())
              if (ok) toast.success('Quote card saved')
            }}
          >
            <DownloadIcon /> Save image
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
