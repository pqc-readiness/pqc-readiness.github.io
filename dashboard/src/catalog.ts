import type { Capability, Catalog, EvidenceStatus, History, News, ServiceRecord, Status } from './types'

export type BadgeKind = Status | Flag

export const STATUS_LABELS: Record<Status, string> = {
  generally_available: 'Generally Available',
  public_preview: 'Public Preview',
  phased_rollout: 'Phased Rollout',
  planned: 'Planned',
  not_publicly_confirmed: 'Not Publicly Confirmed',
  documented_unsupported: 'Documented as Unsupported',
  deprecated: 'Deprecated',
}

export const STATUS_HELP: Record<BadgeKind, string> = {
  generally_available: 'Documented as available, without a preview label.',
  public_preview: 'Documented as a public preview.',
  phased_rollout: 'Documented as rolling out. Your region or connection may not have it yet.',
  planned: 'Publicly announced, not yet available.',
  not_publicly_confirmed: "The provider's public documentation does not confirm it. This does not mean unsupported.",
  documented_unsupported: "The provider's documentation says it is not currently supported.",
  deprecated: 'Documented as deprecated.',
  conflicting_evidence: 'Official pages disagree about at least one capability.',
  partially_confirmed: 'Official pages support only part of the claim for at least one capability.',
}

export const badgeLabel = (kind: BadgeKind) => ({ ...STATUS_LABELS, ...FLAG_LABELS })[kind]

export const TYPE_LABELS: Record<string, string> = {
  key_exchange: 'Key exchange',
  digital_signature: 'Digital signature',
  transport_security: 'Transport security',
  symmetric_encryption: 'Symmetric encryption',
  key_wrapping: 'Key wrapping',
  key_encapsulation: 'Key encapsulation',
  certificate_management: 'Certificate management',
}

export const EVIDENCE_LABELS: Record<EvidenceStatus, string> = {
  confirmed: 'Confirmed by official pages',
  partially_confirmed: 'Incomplete evidence',
  conflicting_evidence: 'Conflicting evidence',
  insufficient_for_confirmation: 'Insufficient evidence',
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

/** The first version of each product with the capability, such as "PAN-OS 11.2 or later". Empty when none is recorded. */
export const minimumVersions = ({ applies_to }: Capability) => (applies_to?.minimum_versions ?? []).map(({ product, version }) => `${product} ${version} or later`)

export const REVIEW_DAYS = 90

/** Whole UTC days since a date, so the time of day never matters. */
export function daysSince(value: string, now = Date.now()): number {
  return Math.floor(now / 86_400_000) - Date.parse(`${value}T00:00:00Z`) / 86_400_000
}

/** True when the documentation was last checked more than 90 days ago. Day 90 is not due yet, day 91 is. */
export function isCheckDue({ derived }: ServiceRecord, now = Date.now()): boolean {
  return !derived.evidence_checked || daysSince(derived.evidence_checked, now) > REVIEW_DAYS
}

/** A person reviewed it, but more than 90 days ago. Never true for a record that nobody has reviewed. */
export function isReviewOverdue({ verification }: ServiceRecord, now = Date.now()): boolean {
  return verification.reviewed_on !== null && daysSince(verification.reviewed_on, now) > REVIEW_DAYS
}

/** Evidence that needs attention. This is about the sources and says nothing about whether a person reviewed the record. */
export type Flag = 'conflicting_evidence' | 'partially_confirmed'
export const FLAG_LABELS: Record<Flag, string> = { conflicting_evidence: 'Conflicting evidence', partially_confirmed: 'Incomplete evidence' }

export function flagOf(capability: Capability): Flag | null {
  if (!capability.requires_review) return null
  return capability.evidence_status === 'conflicting_evidence' ? 'conflicting_evidence' : 'partially_confirmed'
}
export const flagsOf = (record: ServiceRecord): Flag[] => [...new Set(record.capabilities.map(flagOf).filter((flag) => flag !== null))]

/** The parts of a record the pages rely on. Anything else missing shows up as empty, not as a crash. */
function isRecord(value: unknown): value is ServiceRecord {
  const record = value as ServiceRecord
  return (
    typeof record?.service?.id === 'string' &&
    typeof record.service.name === 'string' &&
    Array.isArray(record.service.resource_types) &&
    Array.isArray(record.evidence) &&
    Array.isArray(record.notes) &&
    Array.isArray(record.configuration?.policies) &&
    Array.isArray(record.configuration.prerequisites) &&
    typeof record.verification?.evidence_status === 'string' &&
    Array.isArray(record.capabilities) &&
    record.capabilities.every(
      (cap) =>
        cap?.status in STATUS_LABELS &&
        [cap.algorithms, cap.evidence_refs, cap.requirements, cap.limitations, cap.connection_scope?.supported, cap.connection_scope?.not_covered, cap.connection_scope?.not_verified].every(Array.isArray) &&
        typeof cap.fallback?.description === 'string',
    ) &&
    record.capabilities.some((cap) => cap.id === record.derived?.hybrid_pqc_capability_id)
  )
}

/** Refuse damaged data as a whole. Leaving out one record would make every count wrong without anyone noticing. */
export function checkCatalog(value: unknown): Catalog {
  const catalog = value as Catalog
  if (catalog?.format_version?.split?.('.')[0] !== '2') throw new Error('This dashboard does not support the catalog format it received.')
  if (!Array.isArray(catalog.services) || !Array.isArray(catalog.summary?.providers) || !Array.isArray(catalog.summary.categories)) throw new Error('The catalog file is incomplete.')
  const broken = catalog.services.findIndex((record) => !isRecord(record))
  if (broken >= 0) throw new Error(`The catalog file is damaged at record ${broken + 1}.`)
  return catalog
}

export async function loadCatalog(signal?: AbortSignal): Promise<Catalog> {
  const response = await fetch(`${import.meta.env.BASE_URL}catalog.json`, { signal })
  if (!response.ok) throw new Error(`The catalog could not be loaded (HTTP ${response.status}).`)
  return checkCatalog(await response.json())
}

export async function loadNews(signal?: AbortSignal): Promise<News> {
  const response = await fetch(`${import.meta.env.BASE_URL}news.json`, { signal })
  if (!response.ok) throw new Error(`The news could not be loaded (HTTP ${response.status}).`)
  const news = (await response.json()) as News
  if (news.format_version?.split('.')[0] !== '1') throw new Error('This dashboard does not support the news format it received.')
  return news
}

export async function loadHistory(signal?: AbortSignal): Promise<History> {
  const response = await fetch(`${import.meta.env.BASE_URL}history.json`, { signal })
  if (!response.ok) throw new Error(`The history could not be loaded (HTTP ${response.status}).`)
  const history = (await response.json()) as History
  if (history.format_version?.split('.')[0] !== '1' || !Array.isArray(history.events)) throw new Error('This dashboard does not support the history format it received.')
  return history
}
