// These tests read the generated catalog, so they also check the contract with build_catalog.py.
import { readFileSync } from 'node:fs'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { App } from './App'
import { STATUS_LABELS, checkCatalog, flagOf, hybridCapability, isCheckDue } from './catalog'
import { FILTERS, NO_FILTERS, filterServices, readFilters, servicesHref } from './filters'
import { HANDSHAKES, OFFERS, SERVERS, explain, findHandshake, isHybrid, parseEndpoint } from './handshake'
import { editUrl, reportUrl, repositoryUrl } from './repository'
import type { Catalog, News, ServiceRecord } from './types'

const catalog = JSON.parse(readFileSync('public/catalog.json', 'utf-8')) as Catalog
const news = JSON.parse(readFileSync('public/news.json', 'utf-8')) as News
const reply = (body: unknown, ok = true, newsBody: unknown = news) =>
  vi.fn(async (url: string) => (url.endsWith('news.json') ? { ok: newsBody !== null, status: newsBody ? 200 : 503, json: async () => newsBody } : { ok, status: ok ? 200 : 503, json: async () => body }))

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
  vi.unstubAllEnvs()
})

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
    expect(summary.getAllByRole('link')).toHaveLength(catalog.summary.providers.length)
    for (const { id, name } of catalog.summary.providers) {
      const scopes = catalog.services.filter((s) => s.service.provider === id).map((s) => hybridCapability(s).connection_scope)
      const total = (key: 'supported' | 'not_covered' | 'not_verified') => scopes.reduce((sum, scope) => sum + scope[key].length, 0)
      const [covered, not, unverified] = [total('supported'), total('not_covered'), total('not_verified')]
      const row = summary.getByRole('link', { name: new RegExp(`^${name}`) })
      expect(row.textContent).toBe(`${name}${scopes.length} services${covered} covered of ${covered + not + unverified} connections, ${not} not covered, ${unverified} not publicly confirmed`)
      expect(row.getAttribute('href')).toBe(`#/services?provider=${id}`)
    }
    // One table per provider with a header row, and one row per service.
    expect(screen.getAllByRole('row')).toHaveLength(catalog.summary.providers.length + catalog.services.length)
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

  test('filters by provider', async () => {
    const user = userEvent.setup()
    await open('#/services')
    for (const { id, name } of catalog.summary.providers) {
      await user.selectOptions(screen.getByLabelText('Provider'), name)
      expect(cards()).toEqual(filterServices(catalog.services, { ...NO_FILTERS, provider: id }).map((s) => s.service.name))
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
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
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
    const names = (filters: object) => filterServices(catalog.services, { ...NO_FILTERS, ...filters }).map((s) => s.service.name)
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
      for (const { value } of choices(catalog)) {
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
    for (const item of screen.getAllByRole('listitem')) expect(item.textContent).toMatch(/Documentation checked .*(Pending human review|Reviewed by)/)
    expect(document.body.textContent).not.toMatch(/Verified \w{3} \d/)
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

  test.each(catalog.services.map((s) => [s.service.id, s] as const))('%s draws only hybrid key exchange as hybrid', async (id, record) => {
    await open(`#/services/${id}`)
    const hybrid = hybridCapability(record)
    // The double line and "Covered" mean hybrid PQC, so TLS 1.3, AES and signatures must never use them.
    expect(document.querySelectorAll('.strand-supported')).toHaveLength(hybrid.connection_scope.supported.length)
    const related = screen.queryByRole('region', { name: 'Related capabilities' })
    if (record.capabilities.length > 1) {
      expect(related!.querySelector('.strand')).toBeNull()
      expect(within(related!).queryByText('Covered')).toBeNull()
    }
  })

  test('evidence flags are separate from human review', () => {
    const cap = structuredClone(hybridCapability(catalog.services[0]!))
    expect(flagOf({ ...cap, requires_review: true, evidence_status: 'conflicting_evidence' })).toBe('conflicting_evidence')
    expect(flagOf({ ...cap, requires_review: true, evidence_status: 'partially_confirmed' })).toBe('partially_confirmed')
    expect(flagOf({ ...cap, requires_review: false })).toBeNull()
  })

  test('Front Door policies are not shown as equivalent', async () => {
    await open('#/services/azure-front-door')
    const row = screen.getByRole('row', { name: /SecP384r1MLKEM1024/ })
    expect(within(row).getAllByRole('cell').map((cell) => cell.textContent)).toEqual(['Not included', 'Not included', 'You choose'])
  })

  test('flags a record nobody has checked for 90 days', async () => {
    const record = catalog.services[0]!
    const checked = Date.parse(`${record.verification.last_verified}T00:00:00Z`)
    // Whole days: any time on day 90 is still fine, any time on day 91 is due.
    expect(isCheckDue(record, checked + 90 * 86_400_000)).toBe(false)
    expect(isCheckDue(record, checked + 91 * 86_400_000 - 1)).toBe(false)
    expect(isCheckDue(record, checked + 91 * 86_400_000)).toBe(true)
    vi.stubGlobal('fetch', reply({ ...catalog, services: [{ ...record, verification: { ...record.verification, last_verified: '2020-01-01' } }] }))
    await open(`#/services/${record.service.id}`)
    expect(screen.getByText(/last checked more than 90 days ago/)).toBeTruthy()
  })

  test('names the reviewer only when there is one', async () => {
    const record = structuredClone(catalog.services[0]!)
    record.verification.reviewed_by = 'example-user'
    vi.stubGlobal('fetch', reply({ ...catalog, services: [record] }))
    await open(`#/services/${record.service.id}`)
    expect(screen.getByRole('link', { name: /example-user/ }).getAttribute('href')).toBe('https://github.com/example-user')
    cleanup()
    record.verification.reviewed_by = null
    await open(`#/services/${record.service.id}`)
    expect(screen.getByText('Pending human review')).toBeTruthy()
  })

  test('repository links appear only for a valid repository address', async () => {
    vi.stubEnv('VITE_REPO_URL', '')
    await open('#/services/aws-kms')
    expect(screen.queryByRole('link', { name: /Report a problem/ })).toBeNull()
    cleanup()
    vi.stubEnv('VITE_REPO_URL', 'https://github.com/example/pqc-readiness')
    await open('#/services/aws-kms')
    const record = catalog.services.find((s) => s.service.id === 'aws-kms')!
    expect(screen.getByRole('link', { name: /Report a problem/ }).getAttribute('href')).toBe(reportUrl('https://github.com/example/pqc-readiness', record))
    expect(editUrl('https://github.com/example/pqc-readiness', record)).toBe('https://github.com/example/pqc-readiness/edit/main/catalog/aws/aws-kms.yaml')
    for (const bad of ['javascript:alert(1)', 'https://example.com/a/b', 'https://github.com/only-owner', undefined]) expect(repositoryUrl(bad ?? null)).toBeNull()
  })

  test('unknown services get a helpful page', async () => {
    expect((await open('#/services/nope')).textContent).toBe('Page not found')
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

describe('simulator', () => {
  test('has one consistent recorded result for every choice', () => {
    expect(HANDSHAKES).toHaveLength(SERVERS.length * OFFERS.length * 2)
    for (const { id } of SERVERS) for (const { groups } of OFFERS) for (const tls13Only of [true, false]) {
      const result = findHandshake(id, groups, tls13Only)
      const { outcome } = explain(result)
      expect(outcome === 'failed').toBe(result.protocol === null)
      // Hybrid is claimed only when OpenSSL printed a hybrid group that the client offered.
      if (outcome === 'hybrid') {
        expect(groups.split(':')).toContain(result.group)
        expect(result.output).toContain(`Negotiated TLS1.3 group: ${result.group}`)
      } else expect(isHybrid(result.group ?? '')).toBe(false)
    }
  })

  test('shows the recorded result and hides it when a choice changes', async () => {
    const user = userEvent.setup()
    await open('#/simulator')
    expect(screen.queryByText(/^Negotiated/)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Run simulation' }))
    expect(screen.getByRole('heading', { name: 'Hybrid key exchange negotiated' })).toBeTruthy()
    await user.selectOptions(screen.getByLabelText('Example server supports'), 'classical_only')
    expect(screen.queryByRole('heading', { name: 'Hybrid key exchange negotiated' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Run simulation' }))
    expect(screen.getByRole('heading', { name: 'Handshake failed' })).toBeTruthy()
  })

  test('warns that a TLS 1.2 fallback is not hybrid', async () => {
    const user = userEvent.setup()
    await open('#/simulator')
    await user.selectOptions(screen.getByLabelText('Example server supports'), 'tls12_only')
    await user.click(screen.getByRole('checkbox'))
    await user.click(screen.getByRole('button', { name: 'Run simulation' }))
    expect(screen.getByRole('heading', { name: 'Connected without hybrid PQC' })).toBeTruthy()
    expect(screen.getByText(/fell back to TLS 1.2/)).toBeTruthy()
  })

  const localServer = (result: unknown, ok = true) => vi.fn(async (url: string) => {
    if (url === '/api/status') return { ok: true, json: async () => ({ openssl: 'OpenSSL 3.5.5', powershell: true }) }
    if (url === '/api/test' || url === '/api/relay') return { ok, json: async () => result }
    return reply(catalog)(url)
  })
  const probe = (groups: string, result: string, group: string | null = null) => ({ groups, result, group, output: ['line'] })

  test('runs the test in the page and sends only the host and port', async () => {
    const user = userEvent.setup()
    const fetch = localServer({ reached: true, answer: '15030300020228' })
    vi.stubGlobal('fetch', fetch)
    await open('#/simulator')
    const button = await screen.findByRole('button', { name: 'Test this site' })
    await user.type(screen.getByLabelText('Destination address'), 'https://a.example/path?secret=1')
    await user.click(button)
    expect(await screen.findByRole('heading', { name: 'The test could not tell' })).toBeTruthy()
    const calls = fetch.mock.calls.filter(([url]) => url === '/api/relay') as unknown as [string, { body: string }][]
    expect(calls).toHaveLength(4)
    for (const [, { body }] of calls) {
      const { endpoint, hello } = JSON.parse(body) as { endpoint: string; hello: string }
      expect(endpoint).toBe('a.example:443')
      expect(Buffer.from(hello, 'hex').toString('latin1')).not.toContain('secret')
    }
  })

  test.each([
    ['OpenSSL', 'hybrid', 'Hybrid PQC works on this connection'],
    ['PowerShell', 'hybrid', 'This endpoint selects hybrid PQC'],
    ['OpenSSL', 'no_hybrid', 'No hybrid PQC on this connection'],
  ])('runs %s from its own section: %s', async (tool, verdict, title) => {
    const user = userEvent.setup()
    const windows = tool === 'PowerShell' ? { groups: ['curve25519', 'NistP256'], hybrid: false } : null
    const fetch = localServer({ endpoint: 'a.example:443', verdict, hybrid: [probe('X25519MLKEM768', 'accepted', 'X25519MLKEM768')], classical: probe('X25519', 'accepted', 'X25519'), windows })
    vi.stubGlobal('fetch', fetch)
    await open('#/simulator')
    const field = screen.getByLabelText('Destination address')
    await user.type(field, 'a.example')
    await user.click(await screen.findByRole('button', { name: `Run with ${tool}` }))
    expect(await screen.findByRole('heading', { name: title })).toBeTruthy()
    expect(Boolean(screen.queryByText(/No hybrid group is turned on/))).toBe(tool === 'PowerShell')
    // A new address must not keep the old result.
    await user.type(field, '.test')
    expect(screen.queryByRole('heading', { name: title })).toBeNull()
  })

  test.each([
    ['classical', 'hybrid', 'No. Both parts would have to be.'],
    ['mixed', 'hybrid', 'No. Both parts would have to be.'],
    ['pqc', 'no_hybrid', 'No. Both parts would have to be.'],
    ['unknown', 'hybrid', 'The test could not tell.'],
    ['pqc', 'hybrid', 'Yes. Both parts are.'],
  ])('calls a connection fully post-quantum only when both parts are: %s, %s', async (overall, verdict, answer) => {
    const user = userEvent.setup()
    const certificate = { overall, handshake: 'mldsa65', handshake_kind: 'pqc', certificates: [{ role: 'site', key: 'ML-DSA-65', signature: 'ML-DSA-65', kind: 'pqc' }] }
    vi.stubGlobal('fetch', localServer({ endpoint: 'a.example:443', verdict, hybrid: [probe('X25519MLKEM768', 'accepted')], classical: probe('X25519', 'accepted'), certificate }))
    await open('#/simulator')
    await user.type(screen.getByLabelText('Destination address'), 'a.example')
    await user.click(await screen.findByRole('button', { name: 'Run with OpenSSL' }))
    expect(await screen.findByRole('heading', { name: 'Is this connection fully post-quantum?' })).toBeTruthy()
    expect(screen.getByText(answer)).toBeTruthy()
  })

  test('shows the full PowerShell code and how to run it', async () => {
    await open('#/simulator')
    const code = screen.getByRole('region', { name: 'PowerShell code' }).textContent!
    for (const part of ['param(', 'function New-ClientHello', 'function Read-Selection', 'Get-TlsEccCurve']) expect(code).toContain(part)
    expect(screen.getByText('powershell -ExecutionPolicy Bypass -File .\\Test-PqcEndpoint.ps1 example.com:443')).toBeTruthy()
  })

  test('says which tested groups are post-quantum', async () => {
    await open('#/simulator')
    const items = screen.getAllByRole('listitem').filter((item) => /hybrid PQC\.|classical only\./.test(item.textContent ?? ''))
    expect(items).toHaveLength(4)
    for (const item of items) expect(item.textContent).toContain(item.textContent!.includes('MLKEM') ? 'Yes, hybrid PQC' : 'No, classical only')
  })

  test('explains both halves before a test and puts the simulation last', async () => {
    vi.stubGlobal('fetch', localServer({}))
    await open('#/simulator')
    await screen.findByRole('button', { name: 'Test this site' })
    expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(['Two things have to be ready', 'Look closer', 'See how the two sides agree'])
    expect(screen.getByRole('heading', { name: 'Key exchange' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Certificate' })).toBeTruthy()
  })

  const RETRY = 'cf21ad74e59a6111be1d8c021e65b891c2a211167abb8c5e079e09e2c8a8339c'
  // A server that names whichever single group it is offered.
  const agree = (hello: string) => {
    const group = hello.includes('000a00080006001d') ? '001d' : hello.match(/000a00040002(11e[bcd])/)![1]
    return `1603030038020000340303${RETRY}00130100000c002b0002030400330002${group}`
  }

  test.each([
    ['classical', 'The key exchange is ready. The certificate is not yet.', 'Not ready'],
    ['mixed', 'The key exchange is ready. The certificate is partly there.', 'Partly ready'],
    ['pqc', 'Both parts are post-quantum', 'Ready'],
    [null, 'The key exchange is ready', 'Not checked'],
  ])('answers for both halves from one click: %s certificate', async (overall, title, label) => {
    const user = userEvent.setup()
    const certificate = overall && { overall, handshake: 'x', handshake_kind: 'pqc', certificates: [{ role: 'site', key: 'k', signature: 's', kind: 'pqc' }] }
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { body: string }) => {
      if (url === '/api/status') return { ok: true, json: async () => ({ openssl: 'OpenSSL 3.5.5', powershell: true }) }
      if (url === '/api/relay') return { ok: true, json: async () => ({ reached: true, answer: agree((JSON.parse(init!.body) as { hello: string }).hello) }) }
      if (url === '/api/test') return { ok: true, json: async () => ({ endpoint: 'a.example:443', verdict: 'hybrid', hybrid: [], classical: probe('X25519', 'accepted'), certificate }) }
      return reply(catalog)(url)
    }))
    await open('#/simulator')
    const button = await screen.findByRole('button', { name: 'Test this site' })
    await user.type(screen.getByLabelText('Destination address'), 'a.example')
    await user.click(button)
    expect(await screen.findByRole('heading', { name: title })).toBeTruthy()
    const half = screen.getByRole('heading', { name: 'Certificate' }).parentElement!
    expect(within(half).getByText(label)).toBeTruthy()
  })

  test('shows why a local test did not run', async () => {
    const user = userEvent.setup()
    vi.stubGlobal('fetch', localServer({ error: 'Another test is still running.' }, false))
    await open('#/simulator')
    await user.type(screen.getByLabelText('Destination address'), 'a.example')
    await user.click(await screen.findByRole('button', { name: 'Test this site' }))
    expect((await screen.findByRole('alert')).textContent).toContain('still running')
  })

  test('explains how to run the test when there is no local server', async () => {
    await open('#/simulator')
    expect(await screen.findByText('python scripts/serve.py')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Test this site' })).toBeNull()
  })

  test('builds a command only from a valid host name', async () => {
    const user = userEvent.setup()
    await open('#/simulator')
    expect(screen.getByText('openssl s_client -connect example.com:443 -tls1_3 -groups X25519MLKEM768')).toBeTruthy()
    const field = screen.getByLabelText('Destination address')
    await user.type(field, 'a.example; rm -rf /')
    expect(screen.queryByRole('button', { name: 'Copy OpenSSL command' })).toBeNull()
    expect(parseEndpoint(' a.example ')).toBe('a.example:443')
    expect(parseEndpoint('a.example:8443')).toBe('a.example:8443')
    expect(parseEndpoint('https://a.example:8443/path?q=1#x')).toBe('a.example:8443')
    for (const bad of ['', '-help', 'a.example:0', 'a.example:70000', 'http://a.example', 'https://user@a.example', 'a.example`x`', 'a.example\nrm', '$(x)', 'a..b', 'a-.example']) expect(parseEndpoint(bad)).toBeNull()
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
    await screen.findByRole('heading', { name: /post-quantum ready/ })
  })
})
