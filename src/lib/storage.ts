/**
 * Everything lives in this browser's own storage (IndexedDB) — no account needed.
 * This module keeps that storage from being evicted and offers backup / restore.
 */
import { db } from './db'
import { saveFile } from './platform'

const SETTINGS_KEY = 'folio-settings'

export interface StorageStatus {
  usedMB: number
  quotaMB: number
  persisted: boolean
  supported: boolean
}

export async function storageStatus(): Promise<StorageStatus> {
  const s = navigator.storage
  if (!s?.estimate) return { usedMB: 0, quotaMB: 0, persisted: false, supported: false }
  const [est, persisted] = await Promise.all([s.estimate(), s.persisted?.() ?? Promise.resolve(false)])
  return {
    usedMB: (est.usage ?? 0) / 1048576,
    quotaMB: (est.quota ?? 0) / 1048576,
    persisted,
    supported: true,
  }
}

/** Ask the browser never to clear ReadEz's storage automatically. */
export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}

/** One file with every book, note, bookmark, word, stat and setting. */
export async function exportBackup() {
  const { exportDB } = await import('dexie-export-import')
  await db.meta.put({ key: 'settings', value: localStorage.getItem(SETTINGS_KEY) })
  const blob = await exportDB(db, {
    // converted-PDF caches are rebuilt automatically, so leave them out to keep backups small
    filter: (table, value) => !(table === 'files' && typeof value?.hash === 'string' && value.hash.includes('#')),
  })
  const date = new Date().toISOString().slice(0, 10)
  return saveFile(`ReadEz-backup-${date}.readez`, blob)
}

/** Merge a backup into this browser (existing books are kept; same items are updated). */
export async function importBackup(file: File) {
  const { importInto } = await import('dexie-export-import')
  await importInto(db, file, { overwriteValues: true, acceptVersionDiff: true })
  const settings = (await db.meta.get('settings'))?.value
  if (typeof settings === 'string') localStorage.setItem(SETTINGS_KEY, settings)
}
