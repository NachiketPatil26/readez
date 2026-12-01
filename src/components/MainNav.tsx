import { useLiveQuery } from 'dexie-react-hooks'
import { BarChart3Icon, BookOpenIcon, CompassIcon, LanguagesIcon, LibraryIcon } from 'lucide-react'
import { NavLink } from 'react-router'
import { db } from '@/lib/db'
import { cn } from '@/lib/utils'

const LINKS = [
  { to: '/', label: 'Library', icon: LibraryIcon, end: true },
  { to: '/discover', label: 'Discover', icon: CompassIcon },
  { to: '/words', label: 'Words', icon: LanguagesIcon },
  { to: '/stats', label: 'Stats', icon: BarChart3Icon },
]

function useDueCount() {
  return useLiveQuery(() => db.vocab.where('due').belowOrEqual(Date.now()).filter((v) => !v.deleted).count(), []) ?? 0
}

export function Logo() {
  return (
    <div className="flex items-center gap-2 pr-1">
      <div className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground shadow-sm">
        <BookOpenIcon className="size-4.5" />
      </div>
      <span className="hidden text-lg font-semibold tracking-tighter lg:block">ReadEz</span>
    </div>
  )
}

/** Desktop: pill tabs in the header. */
export function MainNavTabs() {
  const due = useDueCount()
  return (
    <nav className="glass-chip relative hidden items-center gap-0.5 rounded-full p-1 md:flex">
      {LINKS.map((l) => (
        <NavLink
          key={l.to}
          to={l.to}
          end={l.end}
          title={l.label}
          aria-label={l.label}
          className={({ isActive }) =>
            cn(
              'relative flex h-7 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors',
              isActive ? 'bg-background/80 text-foreground shadow-sm dark:bg-white/12' : 'text-muted-foreground hover:text-foreground',
            )
          }
        >
          <l.icon className="size-3.5" />
          <span className="hidden lg:inline">{l.label}</span>
          {l.to === '/words' && due > 0 && (
            <span className="grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[0.6rem] text-primary-foreground tabular-nums">{due}</span>
          )}
        </NavLink>
      ))}
    </nav>
  )
}

/** Phones: a bottom tab bar, like Play Books. */
export function MainNavBottom() {
  const due = useDueCount()
  return (
    <nav className="safe-bottom glass-bar fixed inset-x-0 bottom-0 z-40 md:hidden">
      <div className="grid h-16 grid-cols-4">
        {LINKS.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.end}
            className={({ isActive }) =>
              cn('relative flex flex-col items-center justify-center gap-1 text-[0.68rem] font-medium', isActive ? 'text-primary' : 'text-muted-foreground')
            }
          >
            {({ isActive }) => (
              <>
                <span className={cn('grid h-7 w-14 place-items-center rounded-full transition-colors', isActive && 'bg-primary/12')}>
                  <l.icon className="size-5" />
                </span>
                {l.label}
                {l.to === '/words' && due > 0 && <span className="absolute top-2 right-[calc(50%-22px)] size-2 rounded-full bg-primary" />}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

/** Header used by the secondary screens. */
export function PageHeader({ children }: { children?: React.ReactNode }) {
  return (
    <header className="safe-top glass-bar sticky top-0 z-30">
      <div className="mx-auto flex h-14 max-w-7xl 2xl:max-w-[1680px] items-center gap-3 px-4 sm:px-6">
        <Logo />
        <MainNavTabs />
        <div className="ml-auto flex items-center gap-1">{children}</div>
      </div>
    </header>
  )
}
