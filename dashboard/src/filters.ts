import { FLAG_LABELS, STATUS_LABELS, TYPE_LABELS, flagOf, humanize } from './catalog'
import type { Capability, Catalog, ServiceRecord } from './types'

/**
 * Every filter is defined once, here. The menus, shared links, chips and exports all read these definitions.
 *
 * Filters combine with AND. Service filters look at the record. Capability filters must all match the SAME capability,
 * so "digital signature" with "public preview" never matches a service whose preview is something else.
 */
export type FilterKey = 'provider' | 'category' | 'type' | 'status' | 'evidence'
export type Filters = Record<FilterKey | 'search' | 'sort', string>
export const NO_FILTERS: Filters = { search: '', provider: '', category: '', type: '', status: '', evidence: '', sort: 'name' }

interface Choice {
  value: string
  label: string
}
interface FilterDefinition {
  key: FilterKey
  label: string
  /** The empty choice. */
  all: string
  choices: (catalog: Catalog) => Choice[]
  service?: (record: ServiceRecord, value: string) => boolean
  capability?: (capability: Capability, value: string, record: ServiceRecord) => boolean
}

const isHybrid = (capability: Capability, record: ServiceRecord) => capability.id === record.derived.hybrid_pqc_capability_id
const capabilitiesOf = ({ services }: Catalog) => services.flatMap((record) => record.capabilities)
const present = (values: string[], label: (value: string) => string): Choice[] => [...new Set(values)].sort((a, b) => label(a).localeCompare(label(b), 'en')).map((value) => ({ value, label: label(value) }))

export const FILTERS: FilterDefinition[] = [
  {
    key: 'provider', label: 'Provider', all: 'All providers',
    choices: ({ summary }) => summary.providers.map(({ id, name }) => ({ value: id, label: name })),
    service: ({ service }, value) => service.provider === value,
  },
  {
    key: 'category', label: 'Category', all: 'All categories',
    choices: ({ summary }) => summary.categories.map((value) => ({ value, label: humanize(value) })),
    service: ({ service }, value) => service.category === value,
  },
  {
    // The choice that decides which capability the other capability filters look at. See inScope().
    key: 'type', label: 'Capability', all: 'Hybrid PQC key exchange',
    choices: (catalog) => [{ value: 'any', label: 'Any capability' }, ...present(capabilitiesOf(catalog).map((cap) => cap.type), (type) => `${TYPE_LABELS[type] ?? humanize(type)} (any)`)],
  },
  {
    key: 'status', label: 'Status', all: 'All statuses',
    choices: () => [{ value: 'confirmed_hybrid', label: 'Any confirmed hybrid support' }, ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))],
    capability: (cap, value, record) => (value === 'confirmed_hybrid' ? isHybrid(cap, record) && record.derived.confirmed_hybrid_pqc : cap.status === value),
  },
  {
    key: 'evidence', label: 'Evidence', all: 'Any evidence',
    choices: () => [
      { value: 'confirmed', label: 'Confirmed by official pages' },
      { value: 'unsettled', label: 'Conflicting or incomplete' },
      ...Object.entries(FLAG_LABELS).map(([value, label]) => ({ value, label })),
      { value: 'insufficient_for_confirmation', label: 'Insufficient evidence' },
    ],
    capability: (cap, value) => (value === 'unsettled' ? flagOf(cap) !== null : cap.evidence_status === value),
  },
]

/** With no choice, capability filters look only at hybrid PQC key exchange, which is what the catalog is about. */
const inScope = (cap: Capability, type: string, record: ServiceRecord) => (type === '' ? isHybrid(cap, record) : type === 'any' || cap.type === type)

/** The capabilities of a record that satisfy every capability filter at once. */
export function matchingCapabilities(record: ServiceRecord, filters: Filters): Capability[] {
  return record.capabilities.filter((cap) => inScope(cap, filters.type, record) && FILTERS.every(({ key, capability }) => !capability || !filters[key] || capability(cap, filters[key], record)))
}

export function filterServices(services: ServiceRecord[], filters: Filters): ServiceRecord[] {
  const words = filters.search.toLowerCase().split(/\s+/).filter(Boolean)
  const byName = (a: ServiceRecord, b: ServiceRecord) => a.service.name.localeCompare(b.service.name, 'en')
  return services
    .filter(
      (record) =>
        words.every((word) => record.service.name.toLowerCase().includes(word)) &&
        FILTERS.every(({ key, service }) => !service || !filters[key] || service(record, filters[key])) &&
        matchingCapabilities(record, filters).length > 0,
    )
    .sort((a, b) => {
      if (filters.sort === 'name') return byName(a, b)
      // Records without a date go last in both directions.
      const [x, y] = [a.verification.last_verified, b.verification.last_verified]
      if (x === y) return byName(a, b)
      if (!x) return 1
      if (!y) return -1
      return filters.sort === 'newest' ? y.localeCompare(x) : x.localeCompare(y)
    })
}

export const SORTS: Choice[] = [
  { value: 'name', label: 'Service name' },
  { value: 'newest', label: 'Newest check' },
  { value: 'oldest', label: 'Oldest check' },
]

export function servicesHref(filters: Partial<Filters> = {}): string {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value && value !== NO_FILTERS[key as keyof Filters]) query.set(key, value)
  }
  return `#/services${query.size ? `?${query}` : ''}`
}

/** Read filters from an address. Values that no menu offers are dropped and named, because "0 services" would look like an answer. */
export function readFilters(query: URLSearchParams, catalog: Catalog): { filters: Filters; ignored: string[] } {
  const filters = { ...NO_FILTERS, search: query.get('search') ?? '' }
  const ignored: string[] = []
  for (const [key, value] of query) {
    if (key === 'search' || !value) continue
    if (key === 'status' && value === 'requires_review') {
      // The name this filter had before evidence and human review were separated.
      filters.type = 'any'
      filters.evidence = 'unsettled'
      continue
    }
    const choices = key === 'sort' ? SORTS : FILTERS.find((filter) => filter.key === key)?.choices(catalog)
    if (choices?.some((choice) => choice.value === value)) filters[key as keyof Filters] = value
    else ignored.push(`${key}=${value}`)
  }
  return { filters, ignored }
}

/** Update filters without adding a history entry for every keystroke. */
export function replaceFilters(filters: Filters) {
  window.history.replaceState(null, '', servicesHref(filters))
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}
