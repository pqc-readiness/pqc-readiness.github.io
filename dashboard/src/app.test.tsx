// These tests read the generated catalog, so they also check the contract with build_catalog.py.
import { readFileSync } from 'node:fs'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { App } from './App'
import { NO_FILTERS, STATUS_LABELS, filterServices, hybridCapability } from './catalog'
import type { Catalog, ServiceRecord } from './types'

const catalog = JSON.parse(readFileSync('public/catalog.json', 'utf-8')) as Catalog
const reply = (body: unknown, ok = true) => vi.fn(async () => ({ ok, status: ok ? 200 : 503, json: async () => body }))

async function open(hash: string) {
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
})

describe('overview', () => {
  test('shows counts that match the records', async () => {
    await open('#/')
    const confirmed = catalog.services.filter((s) => s.derived.confirmed_hybrid_pqc).length
    const unconfirmed = catalog.services.filter((s) => hybridCapability(s).status === 'not_publicly_confirmed').length
    expect(screen.getByRole('link', { name: new RegExp(`^${catalog.services.length} ?Services tracked`) })).toBeTruthy()
    expect(screen.getByRole('link', { name: new RegExp(`^${confirmed} ?Confirmed hybrid PQC`) })).toBeTruthy()
    expect(screen.getByRole('link', { name: new RegExp(`^${unconfirmed} ?Not publicly confirmed.*Does not mean unsupported`) })).toBeTruthy()
    expect(screen.getAllByRole('row')).toHaveLength(catalog.services.length + 1)
  })
})

describe('service catalog', () => {
  const cards = () => screen.getAllByRole('listitem').map((item) => within(item).getByRole('heading').textContent)

  test('searches by name and recovers from an empty result', async () => {
    const user = userEvent.setup()
    await open('#/services')
    await user.type(screen.getByLabelText('Service name'), 'front door')
    expect(cards()).toEqual(['Azure Front Door'])
    await user.type(screen.getByLabelText('Service name'), ' zzz')
    expect(screen.getByRole('heading', { name: 'No services match these filters' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(cards()).toHaveLength(catalog.services.length)
  })

  test('filters by category, status and type', async () => {
    const user = userEvent.setup()
    await open('#/services')
    await user.selectOptions(screen.getByLabelText('Category'), 'databases')
    expect(cards()).toEqual(['Azure Cosmos DB', 'Azure SQL Database'])
    await user.selectOptions(screen.getByLabelText('Hybrid PQC status'), 'requires_review')
    expect(cards()).toEqual(['Azure Cosmos DB'])
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    await user.selectOptions(screen.getByLabelText('Capability type'), 'key_wrapping')
    expect(cards()).toEqual(['Azure Key Vault'])
  })

  test('opens with filters taken from the address', async () => {
    await open('#/services?status=phased_rollout')
    expect(cards()).toEqual(['Azure App Service', 'Azure Functions'])
  })

  test('sorts by verification date with unknown dates last', () => {
    const make = (name: string, last_verified: string | null) => {
      const base = structuredClone(catalog.services[0]!)
      return { ...base, service: { ...base.service, name }, verification: { ...base.verification, last_verified } } as ServiceRecord
    }
    const services = [make('A', null), make('B', '2026-01-01'), make('C', '2026-03-01')]
    const names = (sort: string) => filterServices(services, { ...NO_FILTERS, sort }).map((s) => s.service.name).join('')
    expect([names('name'), names('newest'), names('oldest')]).toEqual(['ABC', 'CBA', 'BCA'])
  })
})

describe('service details', () => {
  test.each(catalog.services.map((s) => [s.service.id, s] as const))('%s shows status, scope and evidence', async (id, record) => {
    const heading = await open(`#/services/${id}`)
    expect(heading.textContent).toBe(record.service.name)
    const hybrid = hybridCapability(record)
    expect(screen.getAllByText(STATUS_LABELS[hybrid.status]).length).toBeGreaterThan(0)
    for (const { detail } of Object.values(hybrid.connection_scope).flat()) expect(screen.getAllByText(detail).length).toBeGreaterThan(0)
    for (const item of record.evidence) {
      const links = screen.getAllByRole('link').filter((link) => link.getAttribute('href') === item.url)
      expect(links.length).toBeGreaterThan(0)
      expect(links[0]!.getAttribute('rel')).toContain('noopener')
    }
    if (hybrid.status === 'not_publicly_confirmed') expect(screen.getByText(/This does not mean unsupported/)).toBeTruthy()
  })

  test('Front Door policies are not shown as equivalent', async () => {
    await open('#/services/azure-front-door')
    const row = screen.getByRole('row', { name: /SecP384r1MLKEM1024/ })
    expect(within(row).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['Not included', 'Not included', 'You choose'])
  })

  test('unknown services get a helpful page', async () => {
    expect((await open('#/services/nope')).textContent).toBe('Page not found')
  })
})

describe('application', () => {
  test('moves focus to the heading and updates the title after navigation', async () => {
    const user = userEvent.setup()
    await open('#/')
    await user.click(screen.getByRole('link', { name: 'About' }))
    await waitFor(() => expect(document.activeElement?.textContent).toBe('About this toolkit'))
    expect(document.title).toContain('About this toolkit')
    expect(screen.getByRole('link', { name: 'About' }).getAttribute('aria-current')).toBe('page')
  })

  test('explains a failed load and can retry', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('fetch', reply(null, false))
    await open('#/')
    expect(screen.getByRole('alert').textContent).toContain('HTTP 503')
    vi.stubGlobal('fetch', reply(catalog))
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await screen.findByRole('heading', { name: /post-quantum ready/ })
  })
})
