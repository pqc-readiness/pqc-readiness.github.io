import { useState } from 'react'
import { NO_FILTERS, STATUS_LABELS, TYPE_LABELS, filterServices, formatDate, humanize, hybridCapability, isCheckDue, type Filters } from '../catalog'
import { Algorithm, Badge, CONTAINER, Hops, PageHeader } from '../components'
import { replaceFilters } from '../router'
import type { Catalog } from '../types'

export function Services({ catalog, filters }: { catalog: Catalog; filters: Filters }) {
  const [showFilters, setShowFilters] = useState(false)
  const results = filterServices(catalog.services, filters)
  const types = [...new Set(catalog.services.flatMap((record) => record.capabilities.map((cap) => cap.type)))].sort()
  const providers = new Map(catalog.summary.providers.map(({ id, name }) => [id, name]))
  const set = (key: keyof Filters) => (event: { target: { value: string } }) => replaceFilters({ ...filters, [key]: event.target.value })
  const reset = () => replaceFilters(NO_FILTERS)
  const active = filters.search || filters.provider || filters.category || filters.status || filters.type

  const count = [filters.provider, filters.category, filters.status, filters.type].filter(Boolean).length

  return (
    <>
      <PageHeader title="Service catalog" lead="Search by name, or narrow the list to what you run. Every record links to the provider's own pages.">
        <form role="search" aria-label="Filter services" className="mt-9" onSubmit={(event) => event.preventDefault()}>
          <Field label="Service name">
            <input type="search" className="control min-h-14 text-lg" value={filters.search} onChange={set('search')} placeholder="For example, Front Door" />
          </Field>
          <button type="button" className="button mt-4 md:hidden" aria-expanded={showFilters} aria-controls="filters" onClick={() => setShowFilters(!showFilters)}>
            {showFilters ? 'Hide filters' : `Show filters${count ? ` (${count} on)` : ''}`}
          </button>
          <div id="filters" className={`mt-5 grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 ${showFilters ? '' : 'max-md:hidden'}`}>
            <Field label="Provider">
              <select className="control" value={filters.provider} onChange={set('provider')}>
                <option value="">All providers</option>
                {catalog.summary.providers.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </Field>
            <Field label="Category">
              <select className="control" value={filters.category} onChange={set('category')}>
                <option value="">All categories</option>
                {catalog.summary.categories.map((value) => <option key={value} value={value}>{humanize(value)}</option>)}
              </select>
            </Field>
            <Field label="Hybrid PQC status">
              <select className="control" value={filters.status} onChange={set('status')}>
                <option value="">All statuses</option>
                <option value="confirmed_hybrid">Any confirmed support</option>
                {Object.entries(STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </Field>
            <Field label="Capability type">
              <select className="control" value={filters.type} onChange={set('type')}>
                <option value="">All types</option>
                {types.map((value) => <option key={value} value={value}>{TYPE_LABELS[value] ?? humanize(value)}</option>)}
              </select>
            </Field>
            <Field label="Sort by">
              <select className="control" value={filters.sort} onChange={set('sort')}>
                <option value="name">Service name</option>
                <option value="newest">Newest verification</option>
                <option value="oldest">Oldest verification</option>
              </select>
            </Field>
          </div>
        </form>
      </PageHeader>

      <div className={`${CONTAINER} pt-8 pb-20`}>
        <div className="flex min-h-11 flex-wrap items-center gap-x-5">
          <p role="status" className="font-semibold">{results.length} of {catalog.services.length} services</p>
          {active && results.length > 0 && <button type="button" className="link min-h-11 cursor-pointer" onClick={reset}>Clear filters</button>}
        </div>

        {results.length === 0 ? (
          <div className="mt-3 border-y border-line py-16">
            <h2 className="text-2xl font-semibold tracking-tight">No services match these filters</h2>
            <p className="mt-2 max-w-prose text-muted">An empty result only describes this catalog. It does not mean a provider lacks the capability.</p>
            <button type="button" onClick={reset} className="button button-primary mt-6">Clear filters</button>
          </div>
        ) : (
          <ul className="mt-3 border-t-2 border-ink">
            {results.map((record) => {
              const hybrid = hybridCapability(record)
              return (
                <li key={record.service.id} className="group relative grid gap-x-12 gap-y-5 border-b border-line py-7 hover:bg-sunken lg:grid-cols-[1fr_24rem]">
                  <div>
                    <h2 className="text-xl font-semibold tracking-tight">
                      {/* The link covers the whole row. */}
                      <a href={`#/services/${record.service.id}`} className="quiet-link group-hover:decoration-accent after:absolute after:inset-0">{record.service.name}</a>
                    </h2>
                    <p className="mt-1 text-sm text-muted">
                      {providers.get(record.service.provider)}, {humanize(record.service.category).toLowerCase()}. Verified {formatDate(record.verification.last_verified)}
                      {isCheckDue(record) && <strong className="font-medium text-warn"> (check due)</strong>}
                    </p>
                    <p className="mt-3 max-w-prose">{record.service.summary}</p>
                  </div>
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-x-5 gap-y-2">
                      <Badge kind={record.derived.hybrid_pqc_status} />
                      {record.derived.requires_review && <Badge kind="requires_review" />}
                    </div>
                    <Hops capability={hybrid} />
                    {hybrid.algorithms.length > 0 && <p className="flex flex-wrap gap-1.5 text-sm">{hybrid.algorithms.map(({ name }) => <Algorithm key={name} name={name} />)}</p>}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label>
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
    </label>
  )
}
