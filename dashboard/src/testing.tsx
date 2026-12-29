// Shared by the page tests. They read the generated catalog, so they also check the contract with build_catalog.py.
import { readFileSync } from 'node:fs'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { App } from './App'
import type { Catalog, News } from './types'

export const catalog = JSON.parse(readFileSync('public/catalog.json', 'utf-8')) as Catalog
export const news = JSON.parse(readFileSync('public/news.json', 'utf-8')) as News
export const reply = (body: unknown, ok = true, newsBody: unknown = news) =>
  vi.fn(async (url: string) => (url.endsWith('news.json') ? { ok: newsBody !== null, status: newsBody ? 200 : 503, json: async () => newsBody } : { ok, status: ok ? 200 : 503, json: async () => body }))

export async function open(hash: string) {
  window.location.hash = hash
  render(<App />)
  return screen.findByRole('heading', { level: 1 })
}

beforeEach(() => {
  vi.stubGlobal('fetch', reply(catalog))
  window.scrollTo = vi.fn() as typeof window.scrollTo
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

