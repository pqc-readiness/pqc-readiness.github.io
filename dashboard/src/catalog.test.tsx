import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test } from 'vitest'
import { STATUS_LABELS, hybridCapability } from './catalog'
import { FILTERS, NO_FILTERS, filterServices, readFilters, servicesHref, withFilter } from './filters'
import { catalog, open } from './testing'
import type { Capability, ServiceRecord } from './types'

describe('service catalog', () => {
  const cards = () => within(screen.getByRole('list', { name: 'Services' })).getAllByRole('heading').map((heading) => heading.textContent)

  test('searches by name and recovers from an empty result', async () => {
    const user = userEvent.setup()
    await open('#/services')
    await user.type(screen.getByLabelText('Search'), 'front door')
    expect(cards()).toEqual(['Azure Front Door'])
    await user.type(screen.getByLabelText('Search'), ' zzz')
    expect(screen.getByRole('heading', { name: 'No services match these filters' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(cards()).toHaveLength(catalog.services.length)
  })

  test('filters by provider', async () => {
    const user = userEvent.setup()
    await open('#/services')
    for (const { id, name } of catalog.summary.providers) {
      await user.selectOptions(screen.getByLabelText('Provider'), name)
      expect(cards()).toEqual(filterServices(catalog, { ...NO_FILTERS, provider: id }).map((s) => s.service.name))
      expect(cards().length).toBeGreaterThan(0)
    }
  })

  test('filters by category, status and type', async () => {
    const user = userEvent.setup()
    await open('#/services?provider=azure')
    await user.selectOptions(screen.getByLabelText('Category'), 'databases')
    expect(cards()).toEqual(['Azure Cosmos DB', 'Azure SQL Database'])
    // The conflict is about storage encryption, so it shows only when every capability is searched.
    await user.selectOptions(screen.getByLabelText('Capability'), 'any')
    await user.selectOptions(screen.getByLabelText('Evidence'), 'unsettled')
    expect(cards()).toEqual(['Azure Cosmos DB'])
    await user.click(screen.getByRole('button', { name: 'Clear all' }))
    await user.selectOptions(screen.getByLabelText('Capability'), 'key_wrapping')
    expect(cards()).toEqual(['Azure Key Vault'])
  })

  test('keeps documented as unsupported apart from not confirmed', async () => {
    await open('#/services?status=documented_unsupported')
    expect(cards()).toEqual(['Amazon RDS Proxy'])
  })

  test('opens with filters taken from the address', async () => {
    await open('#/services?status=phased_rollout')
    expect(cards()).toEqual(['Azure App Service', 'Azure Functions'])
  })

  test('capability filters must all match the same capability', () => {
    const names = (filters: object) => filterServices(catalog, { ...NO_FILTERS, ...filters }).map((s) => s.service.name)
    // Google Cloud KMS has GA signatures and an unconfirmed key exchange. Cloudflare Tunnel has preview signatures.
    expect(names({ type: 'digital_signature', status: 'not_publicly_confirmed' })).not.toContain('Cloud Key Management Service')
    expect(names({ type: 'digital_signature', status: 'generally_available' })).toContain('Cloud Key Management Service')
    expect(names({ type: 'digital_signature', status: 'public_preview' })).toEqual(['Cloudflare Tunnel'])
    // Every pair agrees with a direct reading of the records.
    for (const type of new Set(catalog.services.flatMap((s) => s.capabilities.map((c) => c.type))))
      for (const status of Object.keys(STATUS_LABELS))
        expect(names({ type, status }).sort()).toEqual(catalog.services.filter((s) => s.capabilities.some((c) => c.type === type && c.status === status)).map((s) => s.service.name).sort())
    // With no capability chosen, a status describes hybrid key exchange and nothing else.
    expect(names({ status: 'generally_available' }).sort()).toEqual(catalog.services.filter((s) => hybridCapability(s).status === 'generally_available').map((s) => s.service.name).sort())
  })

  test('keeps valid filters from a link, and names the ones it ignores', async () => {
    for (const { key, choices } of FILTERS)
      for (const { value } of choices(catalog, '')) {
        const { filters, ignored } = readFilters(new URLSearchParams(servicesHref({ [key]: value, search: 'a&b' }).split('?')[1]), catalog)
        expect([filters, ignored]).toEqual([{ ...NO_FILTERS, [key]: value, search: 'a&b' }, []])
      }
    await open('#/services?status=nonsense&sort=sideways&provider=aws')
    expect(screen.getByRole('alert').textContent).toContain('status=nonsense, sort=sideways')
    expect(cards()).toHaveLength(catalog.services.filter((s) => s.service.provider === 'aws').length)
    cleanup()
    // An address shared before evidence and human review were separated.
    await open('#/services?status=requires_review')
    expect(cards()).toHaveLength(catalog.services.filter((s) => s.capabilities.some((c) => c.requires_review)).length)
  })

  test('never shows a check date without the review state', async () => {
    await open('#/services')
    for (const heading of screen.getAllByRole('heading', { level: 2 })) expect(heading.closest('li')!.textContent).toMatch(/Documentation checked .*(Pending human review|Reviewed by)/)
    expect(document.body.textContent).not.toMatch(/Verified \w{3} \d/)
  })

  test('sorts by check date with unknown dates last', () => {
    const make = (name: string, evidence_checked: string | null) => {
      const base = structuredClone(catalog.services[0]!)
      return { ...base, service: { ...base.service, name }, derived: { ...base.derived, evidence_checked } } as ServiceRecord
    }
    const services = [make('A', null), make('B', '2026-01-01'), make('C', '2026-03-01')]
    const names = (sort: string) => filterServices({ ...catalog, services }, { ...NO_FILTERS, sort }).map((s) => s.service.name).join('')
    expect([names('name'), names('newest'), names('oldest')]).toEqual(['ABC', 'CBA', 'BCA'])
  })

  const names = (filters: object) => filterServices(catalog, { ...NO_FILTERS, ...filters }).map((s) => s.service.id).sort()
  const having = (test: (cap: Capability) => boolean) => catalog.services.filter((s) => s.capabilities.some(test)).map((s) => s.service.id).sort()

  test('search covers algorithms, protocols, providers, categories, connections and other names', () => {
    expect(names({ search: 'X25519MLKEM768' })).toEqual(having((cap) => cap.algorithms.some(({ name }) => name === 'X25519MLKEM768')))
    expect(names({ search: 'ml-dsa' })).toEqual(having((cap) => cap.algorithms.some(({ name }) => name.startsWith('ML-DSA'))))
    // Hyphens do not matter, and a protocol pair counts as both.
    expect(names({ search: 'mlkem-768' })).toEqual(names({ search: 'ML-KEM768' }))
    expect(names({ search: 'ikev2' })).toEqual(having((cap) => Boolean(cap.protocol?.includes('IKEv2'))))
    expect(names({ search: 'microsoft azure' })).toEqual(names({ provider: 'azure' }))
    expect(names({ search: 'databases' })).toEqual(expect.arrayContaining(names({ category: 'databases' })))
    expect(names({ search: 'warp' })).toEqual(['cloudflare-one-client'])
    expect(names({ search: 'edge to origin' })).toContain('azure-front-door')
    expect(names({ search: 'Microsoft.Network/frontDoors nothing' })).toEqual([])
    // Every word must match.
    expect(names({ search: 'aws ikev2' })).toEqual(['aws-site-to-site-vpn'])
  })

  test('algorithm, protocol, connection and coverage filters read the chosen capability', () => {
    const hybrid = (test: (cap: Capability) => boolean) => catalog.services.filter((s) => test(hybridCapability(s))).map((s) => s.service.id).sort()
    expect(names({ protocol: 'TLS 1.3' })).toEqual(hybrid((cap) => cap.protocol === 'TLS' && cap.protocol_version === '1.3'))
    expect(names({ protocol: 'IKEv2' })).toContain('azure-vpn-gateway')
    expect(names({ protocol: 'TLS' })).toContain('azure-vpn-gateway')
    expect(names({ algorithm: 'SecP384r1MLKEM1024' })).toEqual(hybrid((cap) => cap.algorithms.some(({ name }) => name === 'SecP384r1MLKEM1024')))
    // The same connection must have that coverage. Front Door covers client to edge, not edge to origin.
    expect(names({ connection: 'edge_to_origin', scope: 'supported' })).toEqual(['akamai-cdn', 'cloudflare-proxy', 'fastly-cdn'])
    expect(names({ connection: 'edge_to_origin', scope: 'not_covered' })).toContain('azure-front-door')
    expect(names({ connection: 'edge_to_origin', scope: 'supported', type: 'transport_security' })).toContain('azure-front-door')
    expect(names({ action: 'required' })).toEqual(catalog.services.filter((s) => s.configuration.customer_action_required).map((s) => s.service.id).sort())
    expect(names({ review: 'reviewed' }).length + names({ review: 'pending' }).length).toBe(catalog.services.length)
    expect(names({ freshness: 'due' }).length + names({ freshness: 'current' }).length).toBe(catalog.services.length)
  })

  test('changing the capability drops choices it does not have', async () => {
    const chosen = { ...NO_FILTERS, type: 'digital_signature', algorithm: 'ML-DSA-65', provider: 'aws' }
    expect(withFilter(chosen, 'type', '', catalog)).toEqual({ ...NO_FILTERS, provider: 'aws' })
    expect(withFilter(chosen, 'status', 'planned', catalog).algorithm).toBe('ML-DSA-65')
    // The order in the address does not matter.
    const { filters, ignored } = readFilters(new URLSearchParams('algorithm=ML-DSA-65&type=digital_signature'), catalog)
    expect([filters.algorithm, ignored]).toEqual(['ML-DSA-65', []])
    expect(readFilters(new URLSearchParams('algorithm=ML-DSA-65'), catalog).ignored).toEqual(['algorithm=ML-DSA-65'])
  })

  test('active filters are listed, can be removed one at a time, and stay in the address', async () => {
    const user = userEvent.setup()
    await open('#/services?provider=azure&scope=supported')
    const chips = within(screen.getByRole('list', { name: 'Active filters' }))
    expect(chips.getByRole('button', { name: 'Remove filter Provider: Microsoft Azure' })).toBeTruthy()
    // A filter that hides results is never itself hidden.
    expect(screen.getByRole('button', { name: 'Fewer filters' }).getAttribute('aria-expanded')).toBe('true')
    await user.click(chips.getByRole('button', { name: 'Remove filter Provider: Microsoft Azure' }))
    expect(window.location.hash).toBe('#/services?scope=supported')
    await user.click(screen.getByRole('button', { name: 'Table' }))
    expect(window.location.hash).toBe('#/services?scope=supported&view=table')
    await user.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(window.location.hash).toBe('#/services?view=table')
  })

  test('list and table show the same services', async () => {
    await open('#/services?provider=cloudflare')
    const list = cards()
    cleanup()
    await open('#/services?provider=cloudflare&view=table')
    expect(within(screen.getByRole('table')).getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual(list)
  })

  test('Back undoes a chosen filter, and typing leaves no trail', async () => {
    const user = userEvent.setup()
    await open('#/services')
    const before = window.history.length
    await user.type(screen.getByLabelText('Search'), 'vpn')
    expect(window.history.length).toBe(before)
    await user.selectOptions(screen.getByLabelText('Provider'), 'aws')
    expect(window.history.length).toBe(before + 1)
    window.history.back()
    await waitFor(() => expect(window.location.hash).toBe('#/services?search=vpn'))
    await waitFor(() => expect((screen.getByLabelText('Provider') as HTMLSelectElement).value).toBe(''))
  })

  test('says which capability matched when it is not hybrid key exchange', async () => {
    await open('#/services?type=digital_signature&status=public_preview')
    const row = screen.getByRole('heading', { name: 'Cloudflare Tunnel' }).closest('li')!
    expect(row.textContent).toMatch(/separate from hybrid key exchange:.*Public Preview/)
  })
})
