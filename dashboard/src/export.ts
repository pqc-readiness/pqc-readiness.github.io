import { minimumVersions } from './catalog'
import { hopName, scopeRows } from './components'
import { matchingCapabilities, type Filters } from './filters'
import type { Capability, Catalog, ServiceRecord } from './types'

const NOTE = 'What providers publicly document, not what your resources are configured to do or what a connection negotiated. "not publicly confirmed" does not mean unsupported.'

/**
 * One CSV cell. Spreadsheets run cells that start with these characters as formulas, so they get an apostrophe.
 * Some programs skip leading spaces first, so those do not hide a formula either.
 */
export function csvCell(value: string): string {
  const safe = /^\s*[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

const COLUMNS = [
  'provider', 'service_id', 'service', 'category', 'capability', 'type', 'hybrid_pqc', 'status', 'evidence_status', 'connection', 'coverage', 'detail',
  'protocol', 'algorithms', 'sources', 'oldest_source_check', 'human_review', 'reviewed_by', 'reviewed_on', 'catalog_version',
  'minimum_versions', 'platforms',
] as const

function capabilityRows(record: ServiceRecord, cap: Capability, provider: string, version: string): string[][] {
  const sources = record.evidence.filter(({ id }) => cap.evidence_refs.includes(id))
  const checks = sources.map(({ last_checked }) => last_checked ?? '').sort()
  const rows = scopeRows(cap)
  // A capability without connections still gets a row. Leaving it out would look like it does not exist.
  return (rows.length ? rows : [{ connection: '', label: '', detail: '' }]).map(({ connection, label, detail }) => [
    provider, record.service.id, record.service.name, record.service.category, cap.name, cap.type, cap.pqc_relevance === 'hybrid_pqc' ? 'yes' : 'no', cap.status, cap.evidence_status,
    connection && hopName(connection), cap.pqc_relevance !== 'hybrid_pqc' && label === 'Covered' ? 'Supported' : label, detail,
    [cap.protocol, cap.protocol_version].filter(Boolean).join(' '), cap.algorithms.map(({ name }) => name).join('; '), sources.map(({ url }) => url).join(' '), checks[0] ?? '',
    record.derived.review_state, record.verification.reviewed_by ?? '', record.verification.reviewed_on ?? '', version,
    minimumVersions(cap).join('; '), (cap.applies_to?.platforms ?? []).join('; '),
  ])
}

/** One row per connection of every capability that matches the filters. */
export function toCsv(records: ServiceRecord[], filters: Filters, catalog: Catalog): string {
  const providers = new Map(catalog.summary.providers.map(({ id, name }) => [id, name]))
  const rows = records.flatMap((record) => matchingCapabilities(record, filters).flatMap((cap) => capabilityRows(record, cap, providers.get(record.service.provider) ?? record.service.provider, catalog.content_hash.slice(0, 12))))
  // The mark at the start makes Excel read the file as UTF-8.
  return `\uFEFF${[[...COLUMNS], ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`
}

/** The complete records, as published in catalog.json. */
export const toJson = (records: ServiceRecord[], { format_version, content_hash }: Catalog) =>
  `${JSON.stringify({ format_version, catalog_content_hash: content_hash, note: NOTE, services: records }, null, 2)}\n`

export function download(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = Object.assign(document.createElement('a'), { href: url, download: name })
  link.click()
  URL.revokeObjectURL(url)
}
