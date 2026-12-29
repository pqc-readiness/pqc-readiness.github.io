import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import { csvCell, toCsv, toJson } from './export'
import { NO_FILTERS, filterServices, matchingCapabilities } from './filters'
import { comparableRows, readCompared } from './pages/Compare'
import { catalog, open } from './testing'

const find = (id: string) => catalog.services.find((record) => record.service.id === id)!

describe('comparison', () => {
  test('lines up capabilities only when type and protocol match', () => {
    const records = [find('azure-front-door'), find('cloudflare-tunnel'), find('google-cloud-kms')]
    const rows = comparableRows(records)
    for (const { key, cells } of rows) for (const cap of cells.flat()) expect(`${cap.type}|${cap.protocol ?? ''}`).toBe(key)
    // Every other capability appears exactly once.
    expect(rows.flatMap(({ cells }) => cells.flat())).toHaveLength(records.reduce((sum, record) => sum + record.capabilities.length - 1, 0))
  })

  test('shows documented facts side by side without a winner', async () => {
    await open('#/compare?services=azure-front-door,aws-site-to-site-vpn')
    const table = within(screen.getByRole('table'))
    expect(table.getAllByRole('columnheader').slice(1, 3).map((cell) => cell.textContent)).toEqual(['Azure Front Door', find('aws-site-to-site-vpn').service.name])
    expect(table.getAllByText('No equivalent recorded').length).toBeGreaterThan(0)
    expect(screen.getByText(/different protocols, so their hybrid key exchange is not directly comparable/)).toBeTruthy()
    expect(screen.getByRole('table').textContent).not.toMatch(/better|best|winner|score|%/i)
  })

  test('shows versions and platforms only when a compared service has them', async () => {
    await open('#/compare?services=pan-os-site-to-site-vpn,aws-site-to-site-vpn')
    const cells = (name: string) => within(screen.getByRole('row', { name: new RegExp(`^${name}`) })).getAllByRole('cell').map((cell) => cell.textContent)
    expect(cells('Minimum version')).toEqual(['PAN-OS 11.2 or later', 'None recorded'])
    expect(cells('Platforms')[0]).toContain('VM-Series')
    expect(screen.getByText('PAN-OS 11.1 or later')).toBeTruthy()
    cleanup()
    await open('#/compare?services=azure-front-door,aws-site-to-site-vpn')
    expect(screen.queryByText('Minimum version')).toBeNull()
  })

  test('keeps the choice in the address', async () => {
    const user = userEvent.setup()
    await open('#/compare')
    expect(screen.getByText('Choose two services to start.')).toBeTruthy()
    await user.selectOptions(screen.getByLabelText('Add a service'), 'amazon-s3')
    await user.selectOptions(await screen.findByLabelText('Add a service'), 'azure-storage')
    expect(await screen.findByRole('table')).toBeTruthy()
    expect(window.location.hash).toBe('#/compare?services=amazon-s3,azure-storage')
    await user.selectOptions(screen.getByLabelText('Service 1'), 'Remove from comparison')
    expect(await screen.findByText(/Add at least one more/)).toBeTruthy()
  })

  test('names services it leaves out', () => {
    const { records, ignored } = readCompared(new URLSearchParams('services=amazon-s3,gone,amazon-s3,aws-kms,azure-sql,azure-aks,azure-storage'), catalog)
    expect(records.map(({ service }) => service.id)).toEqual(['amazon-s3', 'aws-kms', 'azure-sql', 'azure-aks'])
    expect(ignored).toEqual(['gone', 'azure-storage'])
  })
})

/** A small reader, so the test does not trust the writer. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [['']]
  let quoted = false
  for (let index = 0; index < text.length; index++) {
    const char = text[index]!
    const row = rows.at(-1)!
    if (quoted && char === '"' && text[index + 1] === '"') (row[row.length - 1] += '"', index++)
    else if (char === '"') quoted = !quoted
    else if (!quoted && char === ',') row.push('')
    else if (!quoted && char === '\r') (rows.push(['']), index++)
    else row[row.length - 1] += char
  }
  return rows.slice(0, -1)
}

describe('export', () => {
  test('spreadsheet formulas are neutralized', () => {
    for (const text of ['=1+1', '+1', '-1', '@SUM(A1)', '\t=1', '\r=1', '  =1']) expect(csvCell(text).replace(/^"/, '')).toMatch(/^'/)
    expect(csvCell('Azure Front Door')).toBe('Azure Front Door')
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"')
  })

  test('CSV has one row for every connection of the matching capabilities', () => {
    for (const change of [{}, { type: 'any' }, { provider: 'azure', scope: 'supported' }]) {
      const filters = { ...NO_FILTERS, ...change }
      const results = filterServices(catalog, filters)
      const text = toCsv(results, filters, catalog)
      expect(text.startsWith('\uFEFFprovider,')).toBe(true)
      const [head, ...rows] = parseCsv(text.slice(1))
      const caps = results.flatMap((record) => matchingCapabilities(record, filters))
      const count = (scope: (typeof caps)[number]['connection_scope']) => scope.supported.length + scope.not_covered.length + scope.not_verified.length
      expect(rows).toHaveLength(caps.reduce((sum, cap) => sum + Math.max(1, count(cap.connection_scope)), 0))
      for (const row of rows) {
        expect(row).toHaveLength(head!.length)
        // "Covered" means hybrid key exchange, in files too.
        const cell = (name: string) => row[head!.indexOf(name)]
        if (cell('coverage') === 'Covered') expect(cell('hybrid_pqc')).toBe('yes')
        expect(cell('sources')).toMatch(/^https:/)
        expect(cell('human_review')).toBe(find(cell('service_id')!).derived.review_state)
      }
    }
  })

  test('both files carry the versions and platforms of each capability', () => {
    const filters = { ...NO_FILTERS, provider: 'palo-alto-networks', type: 'any' }
    const records = filterServices(catalog, filters)
    const [head, ...rows] = parseCsv(toCsv(records, filters, catalog).slice(1))
    const column = (name: string) => rows.map((row) => row[head!.indexOf(name)])
    expect(column('minimum_versions')).toEqual(['PAN-OS 11.2 or later', 'PAN-OS 11.1 or later'])
    expect(column('platforms')[0]).toContain('; VM-Series')
    expect(column('platforms')[1]).toBe('')
    expect(JSON.parse(toJson(records, catalog)).services[0].capabilities[0].applies_to.minimum_versions).toEqual([{ product: 'PAN-OS', version: '11.2' }])
  })

  test('JSON keeps complete records and says which catalog they came from', () => {
    const records = [find('amazon-s3')]
    const data = JSON.parse(toJson(records, catalog))
    expect(data.services).toEqual(records)
    expect(data.catalog_content_hash).toBe(catalog.content_hash)
    expect(data.note).toContain('does not mean unsupported')
  })

  test('downloads exactly the results on screen', async () => {
    const user = userEvent.setup()
    const files: Blob[] = []
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (blob: Blob) => (files.push(blob), 'blob:x'), revokeObjectURL: () => {} }))
    await open('#/services?provider=cloudflare')
    await user.click(screen.getByRole('button', { name: 'Download as JSON' }))
    expect(JSON.parse(await files[0]!.text()).services.map((record: { service: { id: string } }) => record.service.id).sort()).toEqual(filterServices(catalog, { ...NO_FILTERS, provider: 'cloudflare' }).map(({ service }) => service.id).sort())
  })

  test('printing opens folded sections and closes them again', async () => {
    await open('#/services/azure-front-door')
    const folded = () => document.querySelectorAll('details:not([open])').length
    const before = folded()
    expect(before).toBeGreaterThan(0)
    window.dispatchEvent(new Event('beforeprint'))
    expect(folded()).toBe(0)
    window.dispatchEvent(new Event('afterprint'))
    expect(folded()).toBe(before)
  })
})
