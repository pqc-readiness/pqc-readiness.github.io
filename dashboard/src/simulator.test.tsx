import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import { HANDSHAKES, OFFERS, SERVERS, explain, findHandshake, isHybrid, parseEndpoint } from './handshake'
import { catalog, open, reply } from './testing'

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

  test('gives a test to run when the published site has no local server', async () => {
    const user = userEvent.setup()
    await open('#/simulator')
    const button = await screen.findByRole('button', { name: 'Show me the test' })
    expect(screen.queryByRole('button', { name: 'Test this site' })).toBeNull()
    const field = screen.getByLabelText('Destination address')
    await user.click(button)
    expect(document.activeElement).toBe(field)
    await user.type(field, 'https://a.example/path')
    await user.click(button)
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Test a.example from your computer' }))
    expect(screen.getByText('powershell -ExecutionPolicy Bypass -File "$HOME\\Downloads\\Test-PqcEndpoint.ps1" a.example:443')).toBeTruthy()
    const link = screen.getByRole('link', { name: 'Download the test script' })
    expect(link.getAttribute('download')).toBe('Test-PqcEndpoint.ps1')
    expect(decodeURIComponent(link.getAttribute('href')!.split(',').slice(1).join(','))).toContain('function New-ClientHello')
    await user.clear(field)
    await user.type(field, 'a.example; rm -rf /')
    expect(screen.queryByRole('button', { name: 'Copy Windows command' })).toBeNull()
  })

  test('builds a command only from a valid host name', async () => {
    const user = userEvent.setup()
    await open('#/simulator')
    expect(screen.getAllByText('openssl s_client -connect example.com:443 -tls1_3 -groups X25519MLKEM768').length).toBeGreaterThan(0)
    const field = screen.getByLabelText('Destination address')
    await user.type(field, 'a.example; rm -rf /')
    expect(screen.queryByRole('button', { name: 'Copy OpenSSL command' })).toBeNull()
    expect(parseEndpoint(' a.example ')).toBe('a.example:443')
    expect(parseEndpoint('a.example:8443')).toBe('a.example:8443')
    expect(parseEndpoint('https://a.example:8443/path?q=1#x')).toBe('a.example:8443')
    for (const bad of ['', '-help', 'a.example:0', 'a.example:70000', 'http://a.example', 'https://user@a.example', 'a.example`x`', 'a.example\nrm', '$(x)', 'a..b', 'a-.example']) expect(parseEndpoint(bad)).toBeNull()
  })
})
