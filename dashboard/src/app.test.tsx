import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import { checkCatalog, hybridCapability } from './catalog'
import { filterServices, readFilters } from './filters'
import { catalog, news, open, reply } from './testing'

describe('overview', () => {
  test('shows counts that match the records', async () => {
    await open('#/')
    const available = catalog.services.filter((s) => s.derived.hybrid_pqc_status === 'generally_available').length
    const unconfirmed = catalog.services.filter((s) => hybridCapability(s).status === 'not_publicly_confirmed').length
    expect(screen.getByRole('link', { name: `Browse ${catalog.services.length} services` })).toBeTruthy()
    expect(screen.getByRole('link', { name: new RegExp(`^${available} ?Generally Available`) })).toBeTruthy()
    expect(screen.getByRole('link', { name: new RegExp(`^${unconfirmed} ?Not Publicly Confirmed.*does not mean unsupported`) })).toBeTruthy()
    // Each provider row states the same totals as its records and opens its services.
    const summary = within(screen.getByRole('region', { name: 'Connections by provider' }))
    expect(catalog.summary.providers.slice(0, 2).map(({ name }) => name)).toEqual(['Akamai', 'AWS'])
    expect(within(summary.getAllByRole('list')[0]!).getAllByRole('link')).toHaveLength(catalog.summary.providers.length)
    for (const { id, name } of catalog.summary.providers) {
      const scopes = catalog.services.filter((s) => s.service.provider === id).map((s) => hybridCapability(s).connection_scope)
      const total = (key: 'supported' | 'not_covered' | 'not_verified') => scopes.reduce((sum, scope) => sum + scope[key].length, 0)
      const [covered, not, unverified] = [total('supported'), total('not_covered'), total('not_verified')]
      const row = summary.getByRole('link', { name: new RegExp(`^${name}`) })
      expect(row.textContent).toBe(`${name}${scopes.length} ${scopes.length === 1 ? 'service' : 'services'}${covered} covered of ${covered + not + unverified} connections, ${not} not covered, ${unverified} not publicly confirmed`)
      expect(row.getAttribute('href')).toBe(`#/services?provider=${id}`)
    }
    // The totals below the bars add up to every connection, and open the services that have one.
    const totals = within(summary.getByRole('list', { name: 'All connections' })).getAllByRole('link')
    const all = (key: 'supported' | 'not_covered' | 'not_verified') => catalog.services.reduce((sum, s) => sum + hybridCapability(s).connection_scope[key].length, 0)
    expect(totals.map((link) => [parseInt(link.textContent!), link.getAttribute('href')])).toEqual((['supported', 'not_covered', 'not_verified'] as const).map((key) => [all(key), `#/services?scope=${key}`]))
    // The number next to a link is the number of services behind it.
    const pending = screen.getByRole('link', { name: /Pending human review/ })
    expect(parseInt(pending.textContent!)).toBe(catalog.summary.pending_human_review)
    expect(filterServices(catalog, readFilters(new URLSearchParams(pending.getAttribute('href')!.split('?')[1]), catalog).filters)).toHaveLength(catalog.summary.pending_human_review)
    // One table per provider with a header row, and one row per service.
    expect(screen.getAllByRole('row')).toHaveLength(catalog.summary.providers.length + catalog.services.length)
  })
})

describe('news', () => {
  test('lists headlines with dates and filters by publisher', async () => {
    const user = userEvent.setup()
    await open('#/news')
    await screen.findByText(new RegExp(`${news.items.length} of ${news.items.length} headlines`))
    const first = news.items[0]!
    expect(screen.getAllByRole('link').some((link) => link.getAttribute('href') === first.url && link.getAttribute('rel')?.includes('noopener'))).toBe(true)
    await user.selectOptions(screen.getByLabelText('Publisher'), 'standards')
    const standards = new Set(news.sources.filter((s) => s.publisher === 'standards').map((s) => s.id))
    const expected = news.items.filter((item) => standards.has(item.source)).length
    expect(screen.getByText(new RegExp(`^${expected} of `))).toBeTruthy()
    expect(document.querySelectorAll('time')).toHaveLength(expected)
  })

  test('a news failure leaves the catalog usable', async () => {
    vi.stubGlobal('fetch', reply(catalog, true, null))
    await open('#/')
    expect(screen.queryByRole('heading', { name: 'Latest post-quantum news' })).toBeNull()
    expect(screen.getAllByRole('row').length).toBeGreaterThan(catalog.services.length)
    cleanup()
    await open('#/news')
    expect((await screen.findByRole('alert')).textContent).toContain('news did not load')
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

  test('refuses damaged data instead of showing part of it', async () => {
    const damage: ((record: Record<string, any>) => void)[] = [
      (record) => delete record.derived,
      (record) => delete record.evidence,
      (record) => (record.capabilities[0].status = 'supported'),
      (record) => (record.capabilities = []),
      (record) => delete record.capabilities[0].connection_scope.not_verified,
    ]
    for (const break_ of damage) {
      const services = structuredClone(catalog.services)
      break_(services[2]!)
      expect(() => checkCatalog({ ...catalog, services })).toThrow('record 3')
    }
    for (const bad of [null, {}, { format_version: '3.0' }, { format_version: '2.0' }]) expect(() => checkCatalog(bad)).toThrow()
    vi.stubGlobal('fetch', reply({ ...catalog, services: [{}] }))
    await open('#/')
    expect(screen.getByRole('alert').textContent).toContain('damaged at record 1')
  })

  test('a page that breaks does not take the site with it', async () => {
    const user = userEvent.setup()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const services = structuredClone(catalog.services)
    services[0]!.service.category = null as never
    vi.stubGlobal('fetch', reply({ ...catalog, services }))
    expect((await open(`#/services/${services[0]!.service.id}`)).textContent).toBe('This page could not be shown')
    await user.click(screen.getByRole('link', { name: 'About' }))
    await screen.findByRole('heading', { name: 'About this toolkit' })
  })

  test('explains a failed load and can retry', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('fetch', reply(null, false))
    await open('#/')
    expect(screen.getByRole('alert').textContent).toContain('HTTP 503')
    vi.stubGlobal('fetch', reply(catalog))
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await screen.findByRole('heading', { name: /post-quantum readiness/i })
  })
})
