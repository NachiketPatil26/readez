import { ImageIcon, RotateCcwIcon, StarIcon, XIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { type Book, db } from '@/lib/db'
import { FORMAT_LABEL } from '@/lib/formats'
import { cn } from '@/lib/utils'
import { BookCover } from './BookCover'

async function resizeCover(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, 900 / bmp.height)
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale)
  c.height = Math.round(bmp.height * scale)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  return new Promise((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.88))
}

const fmtSize = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} KB`)

export function BookDetailsDialog({ book, onClose }: { book: Book | null; onClose(): void }) {
  const [draft, setDraft] = useState<Book | null>(book)
  const [tagInput, setTagInput] = useState('')
  useEffect(() => {
    setDraft(book)
    setTagInput('')
  }, [book])
  if (!draft) return <Dialog open={false} />

  const patch = (p: Partial<Book>) => setDraft((d) => (d ? { ...d, ...p } : d))
  const addTag = (t: string) => {
    const tag = t.trim().replace(/^#/, '')
    if (tag && !(draft.tags ?? []).includes(tag)) patch({ tags: [...(draft.tags ?? []), tag] })
    setTagInput('')
  }

  return (
    <Dialog open={!!book} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Book details</DialogTitle>
          <DialogDescription>
            {FORMAT_LABEL[draft.format]} · {fmtSize(draft.size)} · added {new Date(draft.addedAt).toLocaleDateString()}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-6 sm:grid-cols-[160px_1fr]">
          <div className="flex flex-col gap-2">
            <BookCover book={draft} />
            <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-md border py-1.5 text-xs hover:bg-muted">
              <ImageIcon className="size-3.5" /> Change cover
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (!f) return
                  try {
                    patch({ cover: await resizeCover(f) })
                  } catch {
                    toast.error("That image couldn't be read")
                  }
                }}
              />
            </label>
            {draft.cover && (
              <button className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground hover:text-foreground" onClick={() => patch({ cover: undefined })}>
                <RotateCcwIcon className="size-3" /> Use generated cover
              </button>
            )}
          </div>
          <div className="flex flex-col gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="bd-title">Title</Label>
              <Input id="bd-title" value={draft.title} onChange={(e) => patch({ title: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bd-author">Author</Label>
              <Input id="bd-author" value={draft.author} onChange={(e) => patch({ author: e.target.value })} placeholder="Unknown author" />
            </div>
            <div className="grid grid-cols-[1fr_88px] gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="bd-series">Series</Label>
                <Input id="bd-series" value={draft.series ?? ''} onChange={(e) => patch({ series: e.target.value || undefined })} placeholder="e.g. Discworld" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="bd-num">Book #</Label>
                <Input
                  id="bd-num"
                  type="number"
                  min={0}
                  step="0.5"
                  value={draft.seriesIndex ?? ''}
                  onChange={(e) => patch({ seriesIndex: e.target.value === '' ? undefined : Number(e.target.value) })}
                />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bd-tags">Tags</Label>
              <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-md border px-2 py-1.5 focus-within:ring-2 focus-within:ring-ring/50">
                {(draft.tags ?? []).map((t) => (
                  <span key={t} className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs">
                    #{t}
                    <button onClick={() => patch({ tags: (draft.tags ?? []).filter((x) => x !== t) })} aria-label={`Remove tag ${t}`}>
                      <XIcon className="size-3" />
                    </button>
                  </span>
                ))}
                <input
                  id="bd-tags"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                      e.preventDefault()
                      addTag(tagInput)
                    } else if (e.key === 'Backspace' && !tagInput && draft.tags?.length) patch({ tags: draft.tags.slice(0, -1) })
                  }}
                  onBlur={() => tagInput && addTag(tagInput)}
                  placeholder={draft.tags?.length ? '' : 'favourite, to-reread, work…'}
                  className="min-w-24 flex-1 bg-transparent text-sm outline-none"
                />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label>Your rating</Label>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} onClick={() => patch({ rating: draft.rating === n ? 0 : n })} aria-label={`${n} star${n > 1 ? 's' : ''}`}>
                    <StarIcon className={cn('size-6 transition-colors', (draft.rating ?? 0) >= n ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/40 hover:text-amber-400')} />
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="bd-review">Review / notes</Label>
              <Textarea id="bd-review" rows={3} value={draft.review ?? ''} onChange={(e) => patch({ review: e.target.value })} placeholder="What did you think?" />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={async () => {
              await db.books.put({ ...draft, title: draft.title.trim() || book!.title, author: draft.author.trim(), updatedAt: Date.now() })
              toast.success('Book details saved')
              onClose()
            }}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
