import { useEffect, useState } from 'react'
import { backend } from '../lib/backend'
import { demoArtUrl } from '../lib/demoSeed'

// Batches signed-URL requests for private images and caches them (~6 days).
const cache = new Map<string, { url: string; exp: number }>()
const pending = new Set<string>()
const listeners = new Map<string, Set<() => void>>()
let timer: ReturnType<typeof setTimeout> | null = null
const TTL = 1000 * 60 * 60 * 24 * 6

function flush() {
  timer = null
  const paths = [...pending]
  pending.clear()
  if (!paths.length) return
  for (let i = 0; i < paths.length; i += 100) {
    const chunk = paths.slice(i, i + 100)
    backend
      .imageUrls(chunk)
      .then((urls) => {
        for (const p of chunk) {
          if (urls[p]) cache.set(p, { url: urls[p], exp: Date.now() + TTL })
          listeners.get(p)?.forEach((fn) => fn())
        }
      })
      .catch(() => {})
  }
}

function request(path: string) {
  // built-in sample illustrations (demo + 2027 Wrapped sample preview)
  if (path.startsWith('demo:')) {
    cache.set(path, { url: demoArtUrl(path), exp: Date.now() + TTL * 100 })
    queueMicrotask(() => listeners.get(path)?.forEach((fn) => fn()))
    return
  }
  pending.add(path)
  if (!timer) timer = setTimeout(flush, 0)
}

export function getCachedUrl(path: string | null | undefined) {
  if (!path) return undefined
  const c = cache.get(path)
  return c && c.exp > Date.now() ? c.url : undefined
}

/** Locally created object URL shown instantly while an upload finishes */
export function primeUrl(path: string, url: string) {
  cache.set(path, { url, exp: Date.now() + TTL })
}

export function useImageUrl(path: string | null | undefined) {
  const [, force] = useState(0)
  useEffect(() => {
    if (!path) return
    const fn = () => force((x) => x + 1)
    if (!listeners.has(path)) listeners.set(path, new Set())
    listeners.get(path)!.add(fn)
    if (!getCachedUrl(path)) request(path)
    return () => {
      listeners.get(path)?.delete(fn)
    }
  }, [path])
  return getCachedUrl(path)
}
