/**
 * Vercel Edge Function: same-origin proxy for book sites that don't send CORS headers
 * (Standard Ebooks, Project Gutenberg). Only allow-listed hosts are proxied, so this can't
 * be used as an open proxy.
 */
export const config = { runtime: 'edge' }

const ALLOWED = [/(^|\.)standardebooks\.org$/, /(^|\.)gutenberg\.org$/, /^gutendex\.com$/]
const MAX_BYTES = 60 * 1024 * 1024

export default async function handler(req: Request): Promise<Response> {
  const target = new URL(req.url).searchParams.get('url')
  let url: URL
  try {
    url = new URL(target ?? '')
  } catch {
    return new Response('Missing or invalid url', { status: 400 })
  }
  if (url.protocol !== 'https:' || !ALLOWED.some((re) => re.test(url.hostname))) {
    return new Response('Host not allowed', { status: 403 })
  }
  const upstream = await fetch(url, {
    headers: { 'user-agent': 'ReadEz/1.0 (+web)', accept: req.headers.get('accept') ?? '*/*' },
    redirect: 'follow',
  })
  const length = Number(upstream.headers.get('content-length') ?? 0)
  if (length > MAX_BYTES) return new Response('File too large', { status: 413 })
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'application/octet-stream',
      // feeds change, ebook files don't
      'cache-control': /\.(epub|azw3|kepub|jpg|png)(\?|$)/.test(url.pathname) ? 'public, max-age=86400' : 'public, max-age=600',
    },
  })
}
