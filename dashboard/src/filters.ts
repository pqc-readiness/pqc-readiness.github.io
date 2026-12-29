import { FLAG_LABELS, STATUS_LABELS, TYPE_LABELS, flagOf, humanize, isCheckDue, isReviewOverdue } from './catalog'
import type { Capability, Catalog, ServiceRecord } from './types'

/**
 * Every filter is defined once, here. The menus, shared links, chips and exports all read these definitions.
 *
 * Filters combine with AND. Service filters look at the record. Capability filters must all match the SAME capability,
 * so "digital signature" with "public preview" never matches a service whose preview is something else.
 */
export type FilterKey = 'provider' | 'category' | 'type' | 'status' | 'scope' | 'connection' | 'algorithm' | 'protocol' | 'action' | 'evidence' | 'freshness' | 'review'
export type Filters = Record<FilterKey | 'search' | 'sort' | 'view', string>
export const NO_FILTERS: Filters = {
  search: '', provider: '', category: '', type: '', status: '', scope: '', connection: '', algorithm: '', protocol: '', action: '', evidence: '', freshness: '', review: '',
  sort: 'name', view: 'list',
}

export interface Choice {
  value: string
  label: string
}
interface FilterDefinition {
  key: FilterKey
  label: string
  /** The empty choice. */
  all: string
  /** Shown under "More filters". */
  more?: boolean
  /** Algorithms, protocols and connections are offered only for the chosen capability type. */
  choices: (catalog: Catalog, type: string) => Choice[]
  service?: (record: ServiceRecord, value: string) => boolean
  capability?: (capability: Capability, value: string, record: ServiceRecord, filters: Filters) => boolean
}

const isHybrid = (capability: Capability, record: ServiceRecord) => capability.id === record.derived.hybrid_pqc_capability_id

/** With no choice, capability filters look only at hybrid PQC key exchange, which is what the catalog is about. */
const inScope = (cap: Capability, type: string, record: ServiceRecord) => (type === '' ? isHybrid(cap, record) : type === 'any' || cap.type === type)
const capabilitiesOf = ({ services }: Catalog, type = 'any') => services.flatMap((record) => record.capabilities.filter((cap) => inScope(cap, type, record)))
const present = (values: string[], label: (value: string) => string = (value) => value): Choice[] =>
  [...new Set(values)].map((value) => ({ value, label: label(value) })).sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true }))

/** "IKEv2 / TLS" is both. "TLS 1.3" is found as TLS and as TLS 1.3. */
export function protocolsOf({ protocol, protocol_version }: Capability): string[] {
  return (protocol?.split(' / ') ?? []).flatMap((name) => (protocol_version ? [name, `${name} ${protocol_version}`] : [name]))
}

const SCOPE_KEYS = ['supported', 'not_covered', 'not_verified'] as const
export const connectionsOf = (cap: Capability, state = '') => SCOPE_KEYS.filter((key) => !state || key === state).flatMap((key) => cap.connection_scope[key].map(({ connection }) => connection))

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
    choices: (catalog) => [{ value: 'any', label: 'Any capability' }, ...present(capabilitiesOf(catalog).map((cap) => cap.type), (type) => `${TYPE_LABELS[type] ?? humanize(type)} (all kinds)`)],
  },
  {
    key: 'status', label: 'Status', all: 'All statuses',
    choices: () => [{ value: 'confirmed_hybrid', label: 'Any confirmed hybrid support' }, ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))],
    capability: (cap, value, record) => (value === 'confirmed_hybrid' ? isHybrid(cap, record) && record.derived.confirmed_hybrid_pqc : cap.status === value),
  },
  {
    key: 'connection', label: 'Connection', all: 'All connections', more: true,
    choices: (catalog, type) => present(capabilitiesOf(catalog, type).flatMap((cap) => connectionsOf(cap)), humanize),
    // Together with "Connection coverage", this asks about that connection and no other.
    capability: (cap, value, _, { scope }) => connectionsOf(cap, scope).includes(value),
  },
  {
    key: 'scope', label: 'Connection coverage', all: 'Any coverage', more: true,
    choices: () => [
      { value: 'supported', label: 'Has a covered connection' },
      { value: 'not_covered', label: 'Has a connection not covered' },
      { value: 'not_verified', label: 'Has an unconfirmed connection' },
    ],
    capability: (cap, value) => connectionsOf(cap, value).length > 0,
  },
  {
    key: 'algorithm', label: 'Algorithm', all: 'All algorithms', more: true,
    choices: (catalog, type) => present(capabilitiesOf(catalog, type).flatMap((cap) => cap.algorithms.map(({ name }) => name))),
    capability: (cap, value) => cap.algorithms.some(({ name }) => name === value),
  },
  {
    key: 'protocol', label: 'Protocol', all: 'All protocols', more: true,
    choices: (catalog, type) => present(capabilitiesOf(catalog, type).flatMap(protocolsOf)),
    capability: (cap, value) => protocolsOf(cap).includes(value),
  },
  {
    key: 'action', label: 'Configuration', all: 'Any configuration', more: true,
    choices: () => [
      { value: 'required', label: 'You must act' },
      { value: 'none', label: 'No action needed' },
      { value: 'configurable', label: 'You can change it' },
      { value: 'unknown', label: 'Not known' },
    ],
    service: ({ configuration: { customer_action_required, configurable } }, value) =>
      value === 'required' ? customer_action_required === true : value === 'none' ? customer_action_required === false : value === 'configurable' ? configurable === true : customer_action_required === null,
  },
  {
    key: 'evidence', label: 'Evidence', all: 'Any evidence', more: true,
    choices: () => [
      { value: 'confirmed', label: 'Confirmed by official pages' },
      { value: 'unsettled', label: 'Conflicting or incomplete' },
      ...Object.entries(FLAG_LABELS).map(([value, label]) => ({ value, label })),
      { value: 'insufficient_for_confirmation', label: 'Insufficient evidence' },
    ],
    capability: (cap, value) => (value === 'unsettled' ? flagOf(cap) !== null : cap.evidence_status === value),
  },
  {
    key: 'freshness', label: 'Documentation check', all: 'Any date', more: true,
    choices: () => [{ value: 'current', label: 'Checked in the past 90 days' }, { value: 'due', label: 'Check due' }],
    service: (record, value) => isCheckDue(record) === (value === 'due'),
  },
  {
    key: 'review', label: 'Human review', all: 'Any review state', more: true,
    choices: () => [{ value: 'pending', label: 'Pending human review' }, { value: 'reviewed', label: 'Reviewed by a person' }, { value: 'overdue', label: 'Review overdue' }],
    service: (record, value) => (value === 'overdue' ? isReviewOverdue(record) : record.derived.review_state === value),
  },
]

/** The capabilities of a record that satisfy every capability filter at once. */
export function matchingCapabilities(record: ServiceRecord, filters: Filters): Capability[] {
  return record.capabilities.filter((cap) => inScope(cap, filters.type, record) && FILTERS.every(({ key, capability }) => !capability || !filters[key] || capability(cap, filters[key], record, filters)))
}

/** Hyphens never decide a match, so "mlkem768" finds ML-KEM-768. */
const plain = (text: string) => text.toLowerCase().replaceAll('-', '')

/** Everything the search looks at. Descriptions are left out: they mention things a service does NOT do. */
function searchText({ service, capabilities }: ServiceRecord, provider: string): string {
  return plain(
    [
      service.name, ...(service.aliases ?? []), provider, humanize(service.category), ...service.resource_types,
      ...capabilities.flatMap((cap) => [cap.name, TYPE_LABELS[cap.type] ?? cap.type, ...protocolsOf(cap), ...cap.algorithms.map(({ name }) => name), ...connectionsOf(cap).map(humanize)]),
    ].join('\n'),
  )
}

export function filterServices({ services, summary }: Catalog, filters: Filters): ServiceRecord[] {
  const words = plain(filters.search).split(/\s+/).filter(Boolean)
  const providers = new Map(summary.providers.map(({ id, name }) => [id, name]))
  const byName = (a: ServiceRecord, b: ServiceRecord) => a.service.name.localeCompare(b.service.name, 'en')
  return services
    .filter((record) => {
      const text = words.length ? searchText(record, providers.get(record.service.provider) ?? '') : ''
      return (
        words.every((word) => text.includes(word)) &&
        FILTERS.every(({ key, service }) => !service || !filters[key] || service(record, filters[key])) &&
        matchingCapabilities(record, filters).length > 0
      )
    })
    .sort((a, b) => {
      if (filters.sort === 'name') return byName(a, b)
      // Records without a date go last in both directions.
      const [x, y] = [a.derived.evidence_checked, b.derived.evidence_checked]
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
const VIEWS: Choice[] = [{ value: 'list', label: 'List' }, { value: 'table', label: 'Table' }]


/** Change one filter, and drop any that the new capability type does not offer. */
export function withFilter(filters: Filters, key: keyof Filters, value: string, catalog: Catalog): Filters {
  const next = { ...filters, [key]: value }
  if (key === 'type')
    for (const filter of FILTERS) if (filter.key !== 'type' && next[filter.key] && !filter.choices(catalog, value).some((choice) => choice.value === next[filter.key])) next[filter.key] = ''
  return next
}

export function activeFilters(filters: Filters, catalog: Catalog): { key: FilterKey; label: string; value: string }[] {
  return FILTERS.filter(({ key }) => filters[key]).map(({ key, label, choices }) => ({ key, label, value: choices(catalog, filters.type).find((choice) => choice.value === filters[key])?.label ?? filters[key] }))
}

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
  const entries = [...query].filter(([key, value]) => key !== 'search' && value)
  // The capability type comes first, because it decides which algorithms, protocols and connections are valid.
  for (const [key, value] of entries.sort(([a], [b]) => Number(b === 'type') - Number(a === 'type'))) {
    if (key === 'status' && value === 'requires_review') {
      // The name this filter had before evidence and human review were separated.
      filters.type = 'any'
      filters.evidence = 'unsettled'
      continue
    }
    const choices = key === 'sort' ? SORTS : key === 'view' ? VIEWS : FILTERS.find((filter) => filter.key === key)?.choices(catalog, filters.type)
    if (choices?.some((choice) => choice.value === value)) filters[key as keyof Filters] = value
    else ignored.push(`${key}=${value}`)
  }
  return { filters, ignored }
}

/** A chosen filter gets its own history entry, so Back undoes it. Typing does not. */
export function showFilters(filters: Filters, typing = false) {
  window.history[typing ? 'replaceState' : 'pushState'](null, '', servicesHref(filters))
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}
