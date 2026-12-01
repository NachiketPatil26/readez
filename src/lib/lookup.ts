/* Online lookups used next to the offline dictionary. Only the selected text is sent. */
import { netFetch } from './platform'

export const LANGUAGES: { code: string; name: string }[] = [
  { code: 'es', name: 'Spanish' },
  { code: 'fr', name: 'French' },
  { code: 'de', name: 'German' },
  { code: 'it', name: 'Italian' },
  { code: 'pt', name: 'Portuguese' },
  { code: 'nl', name: 'Dutch' },
  { code: 'hi', name: 'Hindi' },
  { code: 'mr', name: 'Marathi' },
  { code: 'bn', name: 'Bengali' },
  { code: 'ta', name: 'Tamil' },
  { code: 'te', name: 'Telugu' },
  { code: 'ur', name: 'Urdu' },
  { code: 'ar', name: 'Arabic' },
  { code: 'ru', name: 'Russian' },
  { code: 'uk', name: 'Ukrainian' },
  { code: 'pl', name: 'Polish' },
  { code: 'tr', name: 'Turkish' },
  { code: 'zh-CN', name: 'Chinese (Simplified)' },
  { code: 'ja', name: 'Japanese' },
  { code: 'ko', name: 'Korean' },
  { code: 'id', name: 'Indonesian' },
  { code: 'vi', name: 'Vietnamese' },
  { code: 'sv', name: 'Swedish' },
  { code: 'el', name: 'Greek' },
  { code: 'he', name: 'Hebrew' },
  { code: 'en', name: 'English' },
]

export async function translate(text: string, to: string, signal?: AbortSignal): Promise<string> {
  const q = text.slice(0, 480)
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(q)}&langpair=${encodeURIComponent(`Autodetect|${to}`)}`
  const res = await netFetch(url, { signal })
  if (!res.ok) throw new Error(`Translation failed (${res.status})`)
  const json = (await res.json()) as { responseData?: { translatedText?: string }; responseStatus?: number | string }
  const out = json.responseData?.translatedText
  if (!out || Number(json.responseStatus) >= 400) throw new Error('No translation available')
  return out
}

export interface WikiSummary {
  title: string
  description?: string
  extract: string
  thumbnail?: string
  url: string
}

export async function wikiSummary(term: string, lang = 'en', signal?: AbortSignal): Promise<WikiSummary | null> {
  const title = term.trim().replace(/\s+/g, '_')
  const res = await netFetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}?redirect=true`, {
    signal,
    headers: { accept: 'application/json' },
  })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`Wikipedia lookup failed (${res.status})`)
  const j = (await res.json()) as {
    type?: string
    title: string
    description?: string
    extract?: string
    thumbnail?: { source: string }
    content_urls?: { desktop?: { page?: string } }
  }
  if (!j.extract) return null
  return {
    title: j.title,
    description: j.description,
    extract: j.type === 'disambiguation' ? `“${j.title}” may refer to several things. ${j.extract}` : j.extract,
    thumbnail: j.thumbnail?.source,
    url: j.content_urls?.desktop?.page ?? `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title)}`,
  }
}
