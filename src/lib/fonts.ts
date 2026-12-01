import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { customFontFamily } from '@/stores/settings'
import { type CustomFont, db, uuid } from './db'

const registered = new Map<string, FontFace>()

async function register(font: CustomFont) {
  if (registered.has(font.id)) return
  try {
    const face = new FontFace(customFontFamily(font.id), await font.blob.arrayBuffer())
    await face.load()
    document.fonts.add(face)
    registered.set(font.id, face)
  } catch (e) {
    console.warn('Could not load font', font.name, e)
  }
}

/** Loads every uploaded font into the document; returns the list for pickers. */
export function useCustomFonts(): CustomFont[] {
  const fonts = useLiveQuery(() => db.fonts.orderBy('name').toArray(), []) ?? []
  useEffect(() => {
    fonts.forEach((f) => void register(f))
  }, [fonts])
  return fonts
}

export const FONT_ACCEPT = '.ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2'

/** Validates and stores an uploaded font file. Returns its id. */
export async function addCustomFont(file: File): Promise<string> {
  const id = uuid()
  // make sure the browser can actually parse it before saving
  const probe = new FontFace(`probe-${id}`, await file.arrayBuffer())
  await probe.load()
  const name = file.name
    .replace(/\.(ttf|otf|woff2?)$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b(regular|variable|vf)\b/gi, '')
    .trim()
  await db.fonts.add({ id, name: name || 'Custom font', blob: file, addedAt: Date.now() })
  return id
}

export async function removeCustomFont(id: string) {
  const face = registered.get(id)
  if (face) document.fonts.delete(face)
  registered.delete(id)
  await db.fonts.delete(id)
}
