import type { Capability, Catalog, News, ServiceRecord, Status } from './types'

export type BadgeKind = Status | 'requires_review'

export const STATUS_LABELS: Record<BadgeKind, string> = {
  generally_available: 'Generally Available',
  public_preview: 'Public Preview',
  phased_rollout: 'Phased Rollout',
  planned: 'Planned',
  not_publicly_confirmed: 'Not Publicly Confirmed',
  documented_unsupported: 'Documented as Unsupported',
  deprecated: 'Deprecated',
  requires_review: 'Requires Review',
}

export const STATUS_HELP: Record<BadgeKind, string> = {
  generally_available: 'Documented as available, without a preview label.',
  public_preview: 'Documented as a public preview.',
  phased_rollout: 'Documented as rolling out. Your region or connection may not have it yet.',
  planned: 'Publicly announced, not yet available.',
  not_publicly_confirmed: "The provider's public documentation does not confirm it. This does not mean unsupported.",
  documented_unsupported: "The provider's documentation says it is not currently supported.",
  deprecated: 'Documented as deprecated.',
  requires_review: 'The public sources conflict or are incomplete for at least one capability.',
}

export const TYPE_LABELS: Record<string, string> = {
  key_exchange: 'Key exchange',
  digital_signature: 'Digital signature',
  transport_security: 'Transport security',
  symmetric_encryption: 'Symmetric encryption',
  key_wrapping: 'Key wrapping',
  key_encapsulation: 'Key encapsulation',
  certificate_management: 'Certificate management',
}

const WORDS: Record<string, string> = { api: 'API', smb: 'SMB', nfs: 'NFS', rest: 'REST', frontend: 'front end' }

export function humanize(value: string): string {
  const text = value
    .split('_')
    .map((word) => WORDS[word] ?? word)
    .join(' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function formatDate(value: string | null): string {
  if (!value) return 'Not known'
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`))
}

export function hybridCapability(record: ServiceRecord): Capability {
  const found = record.capabilities.find((cap) => cap.id === record.derived.hybrid_pqc_capability_id)
  if (!found) throw new Error(`Catalog record ${record.service.id} has no hybrid PQC capability`)
  return found
}

export const REVIEW_DAYS = 90

/** True when nobody has re-checked the record for 90 days. This is the one value that depends on today's date. */
export function isCheckDue(record: ServiceRecord, now = Date.now()): boolean {
  const { last_verified } = record.verification
  return !last_verified || now - Date.parse(`${last_verified}T00:00:00Z`) > REVIEW_DAYS * 86_400_000
}

export interface Filters {
  search: string
  provider: string
  category: string
  status: string
  type: string
  sort: string
}

export const NO_FILTERS: Filters = { search: '', provider: '', category: '', status: '', type: '', sort: 'name' }

export function filterServices(services: ServiceRecord[], filters: Filters): ServiceRecord[] {
  const words = filters.search.toLowerCase().split(/\s+/).filter(Boolean)
  const byName = (a: ServiceRecord, b: ServiceRecord) => a.service.name.localeCompare(b.service.name, 'en')
  return services
    .filter(({ service, capabilities, derived }) => {
      const name = service.name.toLowerCase()
      return (
        words.every((word) => name.includes(word)) &&
        (!filters.provider || service.provider === filters.provider) &&
        (!filters.category || service.category === filters.category) &&
        (!filters.type || capabilities.some((cap) => cap.type === filters.type)) &&
        (!filters.status ||
          (filters.status === 'confirmed_hybrid'
            ? derived.confirmed_hybrid_pqc
            : filters.status === 'requires_review'
              ? derived.requires_review
              : derived.hybrid_pqc_status === filters.status))
      )
    })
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

export async function loadCatalog(signal?: AbortSignal): Promise<Catalog> {
  const response = await fetch(`${import.meta.env.BASE_URL}catalog.json`, { signal })
  if (!response.ok) throw new Error(`The catalog could not be loaded (HTTP ${response.status}).`)
  const catalog = (await response.json()) as Catalog
  if (catalog.format_version?.split('.')[0] !== '2') {
    throw new Error('This dashboard does not support the catalog format it received.')
  }
  return catalog
}

export async function loadNews(signal?: AbortSignal): Promise<News> {
  const response = await fetch(`${import.meta.env.BASE_URL}news.json`, { signal })
  if (!response.ok) throw new Error(`The news could not be loaded (HTTP ${response.status}).`)
  const news = (await response.json()) as News
  if (news.format_version?.split('.')[0] !== '1') throw new Error('This dashboard does not support the news format it received.')
  return news
}
