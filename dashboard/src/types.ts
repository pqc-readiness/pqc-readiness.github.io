// The shape of public/catalog.json, written by scripts/build_catalog.py.

export type Status =
  | 'generally_available'
  | 'public_preview'
  | 'phased_rollout'
  | 'planned'
  | 'not_publicly_confirmed'
  | 'documented_unsupported'
  | 'deprecated'

export type EvidenceStatus =
  | 'confirmed'
  | 'partially_confirmed'
  | 'insufficient_for_confirmation'
  | 'conflicting_evidence'

export interface Connection {
  connection: string
  detail: string
}

export interface Capability {
  id: string
  name: string
  type: string
  protocol: string | null
  protocol_version: string | null
  status: Status
  /** What the provider's pages say. Always present on the hybrid capability. */
  provider_statement?: { text: string; evidence_refs: string[] }
  /** This project's reasoning. */
  status_basis: string
  pqc_relevance: 'hybrid_pqc' | 'quantum_resistant' | 'prerequisite' | 'none'
  evidence_status: EvidenceStatus
  evidence_refs: string[]
  algorithms: { name: string; class: 'hybrid_pqc' | 'pqc' | 'classical' | 'symmetric' }[]
  /** Product versions and platforms the pages name. A missing part means the pages do not state it. */
  applies_to?: { minimum_versions?: { product: string; version: string }[]; platforms?: string[]; evidence_refs: string[] }
  connection_scope: { supported: Connection[]; not_covered: Connection[]; not_verified: Connection[] }
  requirements: string[]
  fallback: { behavior: string; description: string }
  limitations: string[]
  requires_review: boolean
}

export interface Policy {
  id: string
  name: string
  description: string
  is_default: boolean
  hybrid_groups: string[]
  classical_groups: string[]
  group_selection: 'fixed' | 'customer_selected'
}

export interface Evidence {
  id: string
  type: string
  title: string
  url: string
  published_date: string | null
  last_checked: string | null
}

export interface ServiceRecord {
  service: { id: string; name: string; aliases?: string[]; provider: string; category: string; resource_types: string[]; summary: string }
  capabilities: Capability[]
  configuration: {
    customer_action_required: boolean | null
    configurable: boolean | null
    summary: string
    policies: Policy[]
    prerequisites: string[]
  }
  evidence: Evidence[]
  verification: { evidence_status: EvidenceStatus; last_verified: string | null; method: string; reviewed_by: string | null; reviewed_on: string | null }
  notes: string[]
  derived: {
    hybrid_pqc_capability_id: string
    hybrid_pqc_status: Status
    confirmed_hybrid_pqc: boolean
    requires_review: boolean
    /** The oldest check among the pages behind the hybrid claim. */
    evidence_checked: string | null
    review_state: 'pending' | 'reviewed'
  }
}

export interface Catalog {
  format_version: string
  content_hash: string
  summary: {
    total_services: number
    confirmed_hybrid_pqc: number
    public_preview: number
    phased_rollout: number
    not_publicly_confirmed: number
    documented_unsupported: number
    requires_review: number
    pending_human_review: number
    last_checked: string | null
    oldest_checked: string | null
    last_verified: string | null
    oldest_verified: string | null
    providers: Named[]
    categories: string[]
  }
  services: ServiceRecord[]
}

export interface Named {
  id: string
  name: string
}

// The shape of public/news.json, written by scripts/update_news.py.
export interface News {
  format_version: string
  publishers: Named[]
  sources: (Named & { publisher: string; last_checked: string | null })[]
  items: { title: string; url: string; published: string; source: string }[]
}

/** One change to the catalog, read from git by scripts/build_history.py. Which fields are set depends on the kind. */
export interface HistoryEvent {
  kind: string
  commit: string
  date: string
  service: string
  service_name: string
  capability?: string
  capability_name?: string
  connection?: string
  from?: string | boolean | null
  to?: string | boolean | null
  added?: string[]
  removed?: string[]
  evidence: string[]
}

// The shape of public/history.json.
export interface History {
  format_version: string
  events: HistoryEvent[]
  /** Cited pages with an open monitoring issue. Null when nobody looked, which is not the same as none. */
  documentation_changes: { url: string; issue: number; kind: 'changed' | 'missing' | 'moved' }[] | null
}
