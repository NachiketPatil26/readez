import { XIcon } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

const phoneQuery = typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px), (max-height: 500px)') : null

/** True on phone-sized screens (either orientation). */
export function useIsPhone() {
  return useSyncExternalStore(
    (cb) => {
      phoneQuery?.addEventListener('change', cb)
      return () => phoneQuery?.removeEventListener('change', cb)
    },
    () => !!phoneQuery?.matches,
    () => false,
  )
}

interface Props {
  label: string
  icon: React.ReactNode
  /** highlight the toolbar button (e.g. a focus mode is on) */
  active?: boolean
  /** desktop popover width */
  width?: number
  children: React.ReactNode
}

/**
 * A toolbar button that opens a settings panel: a popover on larger screens, and on phones a
 * compact bottom sheet without a backdrop, so the page stays visible and changes show live.
 */
export function ReaderPanel({ label, icon, active, width = 380, children }: Props) {
  const phone = useIsPhone()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open || !phone) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, phone])

  const trigger = (
    <Button variant="ghost" size="icon" aria-label={label} aria-expanded={open} className={cn(active && 'text-primary')} onClick={phone ? () => setOpen((o) => !o) : undefined}>
      {icon}
    </Button>
  )

  if (!phone) {
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>{trigger}</PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>
        <PopoverContent align="end" collisionPadding={8} className="p-4" style={{ width: `min(${width}px, calc(100vw - 16px))` }}>
          {children}
        </PopoverContent>
      </Popover>
    )
  }

  return (
    <>
      {trigger}
      {open &&
        createPortal(
          <div
            role="dialog"
            aria-label={label}
            className="reader-sheet glass fixed inset-x-0 bottom-0 z-50 flex max-h-[46vh] flex-col rounded-t-3xl duration-200 animate-in slide-in-from-bottom"
          >
            <div className="relative flex h-9 shrink-0 items-center justify-center">
              <span className="h-1 w-10 rounded-full bg-muted-foreground/30" />
              <Button variant="ghost" size="icon-sm" className="absolute top-1 right-2" onClick={() => setOpen(false)} aria-label={`Close ${label}`}>
                <XIcon />
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">{children}</div>
          </div>,
          document.body,
        )}
    </>
  )
}
