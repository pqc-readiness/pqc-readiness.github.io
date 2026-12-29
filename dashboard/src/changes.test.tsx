import { cleanup, screen, within } from '@testing-library/react'
import { describe as group, expect, test, vi } from 'vitest'
import { describe } from './pages/Changes'
import { catalog, history, news, open, reply } from './testing'
import type { HistoryEvent } from './types'

group('changes', () => {
  test('lists changes by day, newest first, with a link to the commit', async () => {
    vi.stubEnv('VITE_REPO_URL', 'https://github.com/example/toolkit')
    await open('#/changes')
    const days = await screen.findAllByRole('heading', { level: 2 })
    expect(days.map((day) => day.textContent)).toEqual(['Dec 28, 2026', 'Dec 26, 2026'])
    expect(screen.getByText('Hybrid key exchange: status changed from Phased Rollout to Generally Available')).toBeTruthy()
    expect(screen.getAllByRole('link', { name: /See the change/ })[0]!.getAttribute('href')).toBe(`https://github.com/example/toolkit/commit/${'b'.repeat(40)}`)
  })

  test('describes every kind of change without blaming anyone', () => {
    const base: HistoryEvent = { kind: '', commit: '', date: '', service: '', service_name: '', capability_name: 'TLS 1.3', evidence: [] }
    const text = (event: Partial<HistoryEvent>) => describe({ ...base, ...event }).text
    // Not "covered", which means hybrid key exchange everywhere else.
    expect(text({ kind: 'connection', connection: 'edge_to_origin', from: 'not_verified', to: 'supported' })).toBe('TLS 1.3, edge to origin: changed from not publicly confirmed to supported')
    expect(text({ kind: 'connection', connection: 'edge_to_origin', from: null, to: 'not_covered' })).toContain('from not listed to not covered')
    expect(text({ kind: 'customer_action_required', from: null, to: true })).toBe('Action needed from you: changed from not known to yes')
    expect(text({ kind: 'review', from: null, to: 'example-user' })).toBe('Reviewed by example-user')
    for (const kind of ['service_added', 'service_removed', 'capability_added', 'capability_removed', 'status', 'evidence_status', 'algorithms', 'requirements', 'limitations', 'configurable', 'sources', 'checked'])
      expect(text({ kind, from: 'confirmed', to: kind === 'checked' ? '2026-12-26' : 'confirmed' })).not.toMatch(/undefined|Record changed|provider|Microsoft/)
  })

  test('a service shows only its own changes', async () => {
    await open('#/services/azure-front-door')
    const section = (await screen.findByRole('heading', { name: 'Changes' })).closest('section')!
    expect(within(section).getAllByRole('listitem')).toHaveLength(2)
  })

  test('missing history is not shown as "nothing changed"', async () => {
    vi.stubGlobal('fetch', reply(catalog, true, news, null))
    await open('#/changes')
    expect(await screen.findByText(/not available in this copy/)).toBeTruthy()
    cleanup()
    await open('#/')
    expect(screen.queryByRole('heading', { name: 'Recent changes' })).toBeNull()
  })

  test('marks pages with an open finding, and is silent when nobody looked', async () => {
    const record = catalog.services.find((s) => s.service.id === 'azure-front-door')!
    vi.stubEnv('VITE_REPO_URL', 'https://github.com/example/toolkit')
    vi.stubGlobal('fetch', reply(catalog, true, news, { ...history, documentation_changes: [{ url: record.evidence[0]!.url, issue: 7, kind: 'missing' }] }))
    await open('#/services/azure-front-door')
    expect(await screen.findByText(/One cited page changed, moved or disappeared/)).toBeTruthy()
    expect(screen.getByText(/The page no longer exists, waiting for review/)).toBeTruthy()
    expect(screen.getByRole('link', { name: /See the finding/ }).getAttribute('href')).toBe('https://github.com/example/toolkit/issues/7')
    // A finding never touches the status.
    expect(screen.getAllByText('Generally Available').length).toBeGreaterThan(0)
    cleanup()
    vi.stubGlobal('fetch', reply(catalog))
    await open('#/services/azure-front-door')
    expect(document.body.textContent).not.toMatch(/waiting for review|disappeared/)
  })
})
