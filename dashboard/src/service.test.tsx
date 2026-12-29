import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import { STATUS_LABELS, flagOf, hybridCapability, isCheckDue, isReviewOverdue } from './catalog'
import { connectionPaths, scopeRows } from './components'
import { editUrl, reportUrl, repositoryUrl, reviewUrl } from './repository'
import { catalog, open, reply } from './testing'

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
    const checked = Date.parse(`${record.derived.evidence_checked}T00:00:00Z`)
    // Whole days: any time on day 90 is still fine, any time on day 91 is due.
    expect(isCheckDue(record, checked + 90 * 86_400_000)).toBe(false)
    expect(isCheckDue(record, checked + 91 * 86_400_000 - 1)).toBe(false)
    expect(isCheckDue(record, checked + 91 * 86_400_000)).toBe(true)
    vi.stubGlobal('fetch', reply({ ...catalog, services: [{ ...record, derived: { ...record.derived, evidence_checked: '2020-01-01' } }] }))
    await open(`#/services/${record.service.id}`)
    expect(screen.getByText(/last checked more than 90 days ago/)).toBeTruthy()
  })

  test('names the reviewer only when there is one', async () => {
    const record = structuredClone(catalog.services[0]!)
    record.verification = { ...record.verification, reviewed_by: 'example-user', reviewed_on: '2020-01-01' }
    record.derived.review_state = 'reviewed'
    expect(isReviewOverdue(record)).toBe(true)
    expect(isReviewOverdue(record, Date.parse('2020-03-31'))).toBe(false)
    vi.stubGlobal('fetch', reply({ ...catalog, services: [record] }))
    await open(`#/services/${record.service.id}`)
    expect(screen.getAllByRole('link', { name: /example-user/ })[0]!.getAttribute('href')).toBe('https://github.com/example-user')
    expect(document.body.textContent).toContain('(review overdue)')
    cleanup()
    record.verification = { ...record.verification, reviewed_by: null, reviewed_on: null }
    record.derived.review_state = 'pending'
    await open(`#/services/${record.service.id}`)
    expect(screen.getAllByText('Pending human review').length).toBeGreaterThan(0)
  })

  test('repository links appear only for a valid repository address', async () => {
    vi.stubEnv('VITE_REPO_URL', '')
    await open('#/services/aws-kms')
    expect(screen.queryByRole('link', { name: /Report a problem|Review this record/ })).toBeNull()
    cleanup()
    vi.stubEnv('VITE_REPO_URL', 'https://github.com/example/pqc-readiness')
    await open('#/services/aws-kms')
    const record = catalog.services.find((s) => s.service.id === 'aws-kms')!
    expect(screen.getByRole('link', { name: /Report a problem/ }).getAttribute('href')).toBe(reportUrl('https://github.com/example/pqc-readiness', record))
    const review = screen.getByRole('link', { name: /Review this record/ }).getAttribute('href')!
    expect(review).toBe(reviewUrl('https://github.com/example/pqc-readiness', record))
    expect(Object.fromEntries(new URL(review).searchParams)).toEqual({ template: 'review.yml', title: `[Review] ${record.service.name}`, record: 'aws/aws-kms' })
    expect(editUrl('https://github.com/example/pqc-readiness', record)).toBe('https://github.com/example/pqc-readiness/edit/main/catalog/aws/aws-kms.yaml')
    for (const bad of ['javascript:alert(1)', 'https://example.com/a/b', 'https://github.com/only-owner', undefined]) expect(repositoryUrl(bad ?? null)).toBeNull()
  })

  test('states versions and platforms for each capability, and says when a page does not', async () => {
    await open('#/services/pan-os-site-to-site-vpn')
    const fact = (area: HTMLElement, term: string) => within(area).getByText(term).nextElementSibling!.textContent
    const documented = screen.getByRole('region', { name: 'What is documented' })
    expect(fact(documented, 'Minimum version')).toBe('PAN-OS 11.2 or later')
    expect(fact(documented, 'Platforms')).toContain('VM-Series')
    const related = screen.getByRole('region', { name: 'Related capabilities' })
    expect(fact(related, 'Minimum version')).toBe('PAN-OS 11.1 or later')
    expect(fact(related, 'Platforms')).toBe('Not stated in the reviewed pages')
    // Pre-shared keys protect the connection's key exchange, so the note about encryption at rest does not fit.
    expect(related.textContent).toContain('not hybrid key exchange')
    expect(related.textContent).not.toContain('does not protect the network connection')
    cleanup()
    await open('#/services/aws-site-to-site-vpn')
    expect(screen.queryByText('Minimum version')).toBeNull()
  })

  test('unknown services get a helpful page', async () => {
    expect((await open('#/services/nope')).textContent).toBe('Page not found')
  })

  test('states the provider’s words apart from the project’s classification', async () => {
    await open('#/services/amazon-cloudfront')
    const cap = hybridCapability(catalog.services.find((s) => s.service.id === 'amazon-cloudfront')!)
    const said = screen.getByText('What AWS says').closest('div')!
    expect(said.textContent).toContain(cap.provider_statement!.text)
    expect(said.textContent).not.toContain(cap.status_basis)
    expect(screen.getByText('How this project classifies it').closest('div')!.textContent).toContain(cap.status_basis)
  })

  test('joins connections only where they meet on the provider’s side', () => {
    const paths = (id: string) => connectionPaths(scopeRows(hybridCapability(catalog.services.find((s) => s.service.id === id)!))).map(({ nodes }) => nodes.join(' > '))
    expect(paths('azure-front-door')).toEqual(['client > edge > origin'])
    expect(paths('cloudflare-tunnel')).toEqual(['origin > connector > edge'])
    // Four different clients, never one path through a client.
    expect(paths('azure-storage')).toHaveLength(4)
    expect(paths('azure-vpn-gateway')).toEqual(['site > gateway', 'gateway > gateway', 'client > gateway'])
    for (const record of catalog.services) {
      const rows = scopeRows(hybridCapability(record))
      expect(connectionPaths(rows).flatMap(({ hops }) => hops)).toHaveLength(rows.length)
    }
  })

  test('a link can point at one part of the page', async () => {
    const scrolled: string[] = []
    Element.prototype.scrollIntoView = function () { scrolled.push(this.id) }
    await open('#/services/azure-front-door/capability-tls-1-3')
    await waitFor(() => expect(scrolled).toEqual(['capability-tls-1-3']))
    expect((document.getElementById('capability-tls-1-3') as HTMLDetailsElement).open).toBe(true)
    expect(document.activeElement?.tagName).toBe('SUMMARY')
    cleanup()
    // Every link this page offers to copy, or lists, leads somewhere.
    await open('#/services/azure-front-door')
    for (const link of within(screen.getByRole('navigation', { name: 'On this page' })).getAllByRole('link')) expect(document.getElementById(link.getAttribute('href')!.split('/').at(-1)!)).toBeTruthy()
    cleanup()
    // A part that no longer exists still opens the page.
    expect((await open('#/services/azure-front-door/connection-gone')).textContent).toBe('Azure Front Door')
  })

  test('copies links and citations', async () => {
    const user = userEvent.setup()
    await open('#/services/azure-front-door')
    await user.click(screen.getByRole('button', { name: 'Copy link to Edge to origin' }))
    expect(await navigator.clipboard.readText()).toMatch(/#\/services\/azure-front-door\/connection-edge_to_origin$/)
    const source = catalog.services.find((s) => s.service.id === 'azure-front-door')!.evidence[0]!
    await user.click(screen.getByRole('button', { name: `Copy citation for ${source.title}` }))
    expect(await navigator.clipboard.readText()).toBe(`Microsoft Azure, "${source.title}", ${source.url}, checked ${source.last_checked}`)
  })
})
