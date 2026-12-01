import { useEffect, useMemo, useState } from 'react'
import type { Book } from '@/lib/db'
import { FORMAT_LABEL } from '@/lib/formats'
import { cn } from '@/lib/utils'

function hueOf(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return h % 360
}

export function useObjectUrl(blob?: Blob) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!blob) return setUrl(undefined)
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return url
}

/** Book cover with a typographic fallback for files that don't ship one. */
export function BookCover({ book, className }: { book: Pick<Book, 'cover' | 'title' | 'author' | 'format' | 'hash'>; className?: string }) {
  const url = useObjectUrl(book.cover)
  const hue = useMemo(() => hueOf(book.hash || book.title), [book.hash, book.title])

  return (
    <div
      className={cn(
        'relative aspect-[2/3] w-full overflow-hidden rounded-[4px] bg-muted shadow-[0_1px_2px_rgb(0_0_0/0.12),0_6px_16px_-6px_rgb(0_0_0/0.28)] ring-1 ring-black/5',
        className,
      )}
    >
      {url ? (
        <img src={url} alt="" className="absolute inset-0 size-full object-cover" draggable={false} />
      ) : (
        <div
          className="absolute inset-0 flex flex-col justify-between p-[9%] text-white [container-type:inline-size]"
          style={{
            background: `linear-gradient(155deg, oklch(0.52 0.11 ${hue}) 0%, oklch(0.34 0.09 ${(hue + 40) % 360}) 100%)`,
          }}
        >
          <div className="h-px w-1/3 bg-white/50" />
          <div>
            <div className="line-clamp-5 text-[clamp(0.75rem,11cqw,1.4rem)] leading-tight font-semibold tracking-tight">
              {book.title}
            </div>
            {book.author && <div className="mt-2 line-clamp-2 text-[clamp(0.55rem,6cqw,0.75rem)] tracking-wide text-white/75 uppercase">{book.author}</div>}
          </div>
          <div className="font-mono text-[0.6rem] font-medium tracking-[0.2em] text-white/60 uppercase">{FORMAT_LABEL[book.format]}</div>
        </div>
      )}
      {/* spine highlight */}
      <div className="pointer-events-none absolute inset-y-0 left-0 w-[6%] bg-gradient-to-r from-black/20 via-white/10 to-transparent" />
    </div>
  )
}
