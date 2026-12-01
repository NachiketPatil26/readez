import { CoffeeIcon, MonitorIcon, MoonIcon, SunIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { type ThemeName, useSettings } from '@/stores/settings'
import { useResolvedTheme } from './theme-provider'

export const THEME_OPTIONS: { value: ThemeName; label: string; icon: typeof SunIcon }[] = [
  { value: 'light', label: 'Light', icon: SunIcon },
  { value: 'sepia', label: 'Sepia', icon: CoffeeIcon },
  { value: 'dark', label: 'Dark', icon: MoonIcon },
  { value: 'system', label: 'System', icon: MonitorIcon },
]

export function ThemeToggle({ className }: { className?: string }) {
  const theme = useSettings((s) => s.theme)
  const set = useSettings((s) => s.set)
  const resolved = useResolvedTheme()
  const Icon = resolved === 'dark' ? MoonIcon : resolved === 'sepia' ? CoffeeIcon : SunIcon
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className={className} aria-label="Reading mode">
              <Icon />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>Reading mode</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuLabel>Reading mode</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme} onValueChange={(v) => set({ theme: v as ThemeName })}>
          {THEME_OPTIONS.map((o) => (
            <DropdownMenuRadioItem key={o.value} value={o.value}>
              <o.icon className="text-muted-foreground" />
              {o.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
