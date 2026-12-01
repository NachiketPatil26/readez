import { BookAIcon, CheckCircle2Icon, DownloadIcon, LoaderCircleIcon, MonitorDownIcon, ShieldAlertIcon, ShieldCheckIcon, UploadIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { downloadDictionary, onDictionaryProgress, verifyDictionaryDownload } from '@/lib/dictionary'
import { useInstallPrompt } from '@/lib/install'
import { exportBackup, importBackup, requestPersistence, type StorageStatus, storageStatus } from '@/lib/storage'

const fmt = (mb: number) => (mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.max(0.1, mb).toFixed(mb < 10 ? 1 : 0)} MB`)

/** Where your books live (this browser), keeping them safe, installing, and backups. */
export function StorageSection() {
  const [status, setStatus] = useState<StorageStatus | null>(null)
  const [busy, setBusy] = useState<'export' | 'import' | null>(null)
  const install = useInstallPrompt()
  const refresh = () => void storageStatus().then(setStatus)
  useEffect(refresh, [])
  const [dict, setDict] = useState<'checking' | 'saved' | 'missing' | number>('checking')
  useEffect(() => {
    void verifyDictionaryDownload().then((ok) => setDict((d) => (typeof d === 'number' ? d : ok ? 'saved' : 'missing')))
    return onDictionaryProgress((done, total) => setDict(done >= total ? 'saved' : Math.round((done / total) * 100)))
  }, [])

  return (
    <div className="flex flex-col gap-3">
      <Label className="text-[0.8rem] font-normal text-muted-foreground">Your books & storage</Label>
      <p className="text-[0.72rem] leading-relaxed text-muted-foreground">
        Books, notes and progress are saved in this browser on this device — no account needed.
      </p>

      {status?.supported && (
        <div className="flex flex-col gap-1.5">
          <Progress value={status.quotaMB ? Math.max(1, (status.usedMB / status.quotaMB) * 100) : 0} className="h-1.5" />
          <div className="flex justify-between font-mono text-[0.68rem] text-muted-foreground">
            <span>{fmt(status.usedMB)} used</span>
            <span>{fmt(status.quotaMB)} available</span>
          </div>
        </div>
      )}

      {status?.persisted ? (
        <div className="flex items-start gap-2 rounded-md bg-primary/10 px-2.5 py-2 text-[0.72rem] text-primary">
          <ShieldCheckIcon className="mt-px size-3.5 shrink-0" />
          Protected — your browser won't clear your books on its own.
        </div>
      ) : (
        <div className="flex flex-col gap-2 rounded-md bg-muted px-2.5 py-2 text-[0.72rem] text-muted-foreground">
          <div className="flex items-start gap-2">
            <ShieldAlertIcon className="mt-px size-3.5 shrink-0" />
            <span>Browsers can clear website storage if it isn't used for a while. Protect it, or install ReadEz.</span>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              const ok = await requestPersistence()
              refresh()
              if (ok) toast.success('Your books are protected')
              else toast("Your browser didn't allow it yet — installing ReadEz or making a backup keeps books safe.")
            }}
          >
            <ShieldCheckIcon /> Keep my books safe
          </Button>
        </div>
      )}

      {!install.installed &&
        (install.canPrompt ? (
          <Button size="sm" variant="outline" onClick={() => void install.install()}>
            <MonitorDownIcon /> Install ReadEz as an app
          </Button>
        ) : (
          <p className="text-[0.7rem] text-muted-foreground">
            <MonitorDownIcon className="mr-1 inline size-3.5 align-[-2px]" />
            {install.ios ? 'Install: tap Share, then “Add to Home Screen”.' : 'Install: use your browser menu → “Install ReadEz” / “Add to Home Screen”.'}
          </p>
        ))}
      {install.installed && (
        <p className="flex items-center gap-1.5 text-[0.7rem] text-muted-foreground">
          <CheckCircle2Icon className="size-3.5 text-primary" /> Installed as an app
        </p>
      )}

      <div className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-[0.72rem]">
        <span className="flex items-center gap-2">
          <BookAIcon className="size-3.5 text-muted-foreground" />
          {dict === 'saved'
            ? 'Offline dictionary saved on this device'
            : typeof dict === 'number'
              ? `Saving offline dictionary… ${dict}%`
              : dict === 'checking'
                ? 'Checking offline dictionary…'
                : 'Offline dictionary not saved yet'}
        </span>
        {dict === 'saved' ? (
          <CheckCircle2Icon className="size-4 shrink-0 text-primary" />
        ) : typeof dict === 'number' ? (
          <LoaderCircleIcon className="size-4 shrink-0 animate-spin text-muted-foreground" />
        ) : (
          <Button
            size="xs"
            variant="outline"
            disabled={dict === 'checking'}
            onClick={async () => {
              setDict(0)
              const ok = await downloadDictionary()
              setDict(ok ? 'saved' : 'missing')
              if (!ok) toast.error("Couldn't save the dictionary — check your connection and try again.")
            }}
          >
            Save (~6 MB)
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={!!busy}
          onClick={async () => {
            setBusy('export')
            try {
              await exportBackup()
              toast.success('Backup saved', { description: 'Keep the .readez file somewhere safe (e.g. iCloud / Google Drive).' })
            } catch (e) {
              toast.error("Couldn't create the backup", { description: e instanceof Error ? e.message : undefined })
            } finally {
              setBusy(null)
            }
          }}
        >
          {busy === 'export' ? <LoaderCircleIcon className="animate-spin" /> : <DownloadIcon />} Back up
        </Button>
        <Button size="sm" variant="secondary" disabled={!!busy} asChild>
          <label className="cursor-pointer">
            {busy === 'import' ? <LoaderCircleIcon className="animate-spin" /> : <UploadIcon />} Restore
            <input
              type="file"
              accept=".readez,application/json"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                setBusy('import')
                try {
                  await importBackup(file)
                  toast.success('Library restored — reloading…')
                  setTimeout(() => location.reload(), 900)
                } catch (err) {
                  toast.error("That file couldn't be restored", { description: err instanceof Error ? err.message : undefined })
                  setBusy(null)
                }
              }}
            />
          </label>
        </Button>
      </div>
      <p className="text-[0.68rem] text-muted-foreground">Use a backup to move your library to another browser or device.</p>
    </div>
  )
}
