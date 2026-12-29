// Shared by the page tests. They read the generated catalog, so they also check the contract with build_catalog.py.
import { readFileSync } from 'node:fs'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'
import { App } from './App'
import type { Catalog, History, News } from './types'

export const catalog = JSON.parse(readFileSync('public/catalog.json', 'utf-8')) as Catalog
export const news = JSON.parse(readFileSync('public/news.json', 'utf-8')) as News
export const history: History = {
  format_version: '1.0',
  events: [
    { kind: 'status', commit: 'b'.repeat(40), date: '2026-12-28', service: 'azure-front-door', service_name: 'Azure Front Door', capability: 'x', capability_name: 'Hybrid key exchange', from: 'phased_rollout', to: 'generally_available', evidence: [] },
    { kind: 'requirements', commit: 'b'.repeat(40), date: '2026-12-28', service: 'azure-storage', service_name: 'Azure Storage', capability: 'y', capability_name: 'TLS 1.3', added: ['A new requirement.'], removed: [], evidence: [] },
    { kind: 'service_added', commit: 'a'.repeat(40), date: '2026-12-26', service: 'azure-front-door', service_name: 'Azure Front Door', to: 'phased_rollout', evidence: [] },
  ],
  documentation_changes: null,
}
export const reply = (body: unknown, ok = true, newsBody: unknown = news, historyBody: unknown = history) =>
  vi.fn(async (url: string) => (url.endsWith('history.json') ? { ok: historyBody !== null, status: historyBody ? 200 : 404, json: async () => historyBody } : url.endsWith('news.json') ? { ok: newsBody !== null, status: newsBody ? 200 : 503, json: async () => newsBody } : { ok, status: ok ? 200 : 503, json: async () => body }))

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
