import { PauseIcon, PlayIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { useAppearance, useSettings } from '@/stores/settings'

interface Props {
  kind: 'reflow' | 'pdf' | 'fixed'
  autoTurn: boolean
  onAutoTurn(v: boolean): void
}

export function FocusMenu({ kind, autoTurn, onAutoTurn }: Props) {
  const s = useAppearance()
  const set = useSettings((x) => x.set)
  return (
    <div className="flex flex-col gap-4">
      <div className="text-sm font-semibold">Focus</div>

      <label className="flex cursor-pointer items-start justify-between gap-4">
        <span className="flex flex-col">
          <span className="text-[0.82rem]">
            <b>Bion</b>ic <b>read</b>ing
          </span>
          <span className="text-[0.7rem] text-muted-foreground">
            {kind === 'reflow' ? 'Bolds the start of each word so your eyes glide along.' : 'Available for reflowable books (not PDFs).'}
          </span>
        </span>
        <Switch disabled={kind !== 'reflow'} checked={s.bionic && kind === 'reflow'} onCheckedChange={(v) => set({ bionic: v })} />
      </label>

      <Separator />
      <label className="flex cursor-pointer items-start justify-between gap-4">
        <span className="flex flex-col">
          <span className="text-[0.82rem]">Line focus</span>
          <span className="text-[0.7rem] text-muted-foreground">Dims everything except the lines you're reading. Follows your pointer or finger; ↑/↓ moves it.</span>
        </span>
        <Switch checked={s.lineFocus} onCheckedChange={(v) => set({ lineFocus: v })} />
      </label>
      {s.lineFocus && (
        <div className="flex flex-col gap-2">
          <div className="flex justify-between">
            <Label className="text-[0.8rem] font-normal text-muted-foreground">Band height</Label>
            <span className="text-xs text-muted-foreground tabular-nums">{s.lineFocusLines} lines</span>
          </div>
          <Slider value={[s.lineFocusLines]} min={1} max={8} step={1} onValueChange={([v]) => set({ lineFocusLines: v })} />
        </div>
      )}

      <Separator />
      <div className="flex items-start justify-between gap-4">
        <span className="flex flex-col">
          <span className="text-[0.82rem]">Auto page turn</span>
          <span className="text-[0.7rem] text-muted-foreground">Hands-free reading. Pauses when you open a panel or select text.</span>
        </span>
        <Button size="sm" variant={autoTurn ? 'default' : 'outline'} onClick={() => onAutoTurn(!autoTurn)}>
          {autoTurn ? <PauseIcon /> : <PlayIcon />}
          {autoTurn ? 'Pause' : 'Start'}
        </Button>
      </div>
      <div className="flex flex-col gap-2">
        <div className="flex justify-between">
          <Label className="text-[0.8rem] font-normal text-muted-foreground">Seconds per page</Label>
          <span className="text-xs text-muted-foreground tabular-nums">{s.autoTurnSeconds}s</span>
        </div>
        <Slider value={[s.autoTurnSeconds]} min={5} max={180} step={1} onValueChange={([v]) => set({ autoTurnSeconds: v })} />
      </div>
    </div>
  )
}
