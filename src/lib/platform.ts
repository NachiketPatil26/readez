/* Small platform layer for the web app. */

/** Save a file the user asked for (export, quote card) as a browser download. */
export async function saveFile(name: string, data: Blob): Promise<boolean> {
  const url = URL.createObjectURL(data)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
  return true
}

/** Open a web link in a new tab. */
export async function openExternal(url: string) {
  window.open(url, '_blank', 'noopener')
}

/**
 * fetch() for online features (Discover store, translate, Wikipedia). Book sites don't send CORS
 * headers, so cross-origin requests go through a same-origin proxy: Vite's in dev, the
 * `/api/proxy` serverless function on Vercel in production.
 */
const NEEDS_PROXY = [/(^|\.)standardebooks\.org$/, /(^|\.)gutenberg\.org$/, /^gutendex\.com$/]

export async function netFetch(url: string, init?: RequestInit): Promise<Response> {
  const host = new URL(url, location.href).hostname
  // in dev, Vite's proxy handles everything; in production only the hosts that block CORS
  if (import.meta.env.DEV ? !url.startsWith(location.origin) : NEEDS_PROXY.some((re) => re.test(host))) {
    return fetch(`${import.meta.env.DEV ? '/__proxy' : '/api/proxy'}?url=${encodeURIComponent(url)}`, init)
  }
  return fetch(url, init)
}
